import type { User } from "@prisma/client";
import {
  DATING_GENDER_SETUP_CODE,
  DATING_GENDER_SETUP_MESSAGE,
  DATING_INACTIVE_HIDE_DAYS,
  DATING_INTRO_NOTE_MAX,
  DATING_MAX_AGE,
  DATING_MIN_AGE,
  DATING_PHOTO_LIMIT,
  DATING_PHOTO_MAX_BYTES,
  ageFromDateOfBirth,
  datingActivityLabel,
  datingGenderSetupComplete,
  datingProfilesMutuallyCompatible,
  isDatingIntentTag,
  isAdultDateOfBirth,
  parseDatingGender,
  parseDatingInterestedIn,
  type DatingProfileDto,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { parseJsonArray } from "./ids.js";
import { HttpError } from "./http.js";
import { deleteStoredPhoto, storePhotoObject } from "./storage.js";
import { notifyUsers } from "./email.js";
import { isMembershipActive } from "./users.js";
import { datingAgeRestrictedError } from "./datingAge.js";
import { applyDistance, parseViewerGeo, pointFromRecord, storedCoordinates } from "./geo.js";
import { writeSecurityAudit } from "./security.js";

const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export function sniffDatingImage(buffer: Buffer) {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return "image/png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

function normalizeInterests(value: unknown) {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  return [...new Set(items.map((item) => String(item).trim()).filter(Boolean))].slice(0, 12);
}

function normalizeIntentTags(value: unknown) {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  return [...new Set(items.map((item) => String(item).trim()).filter(isDatingIntentTag))];
}

function normalizeIntroNote(value: unknown) {
  return String(value || "").trim().slice(0, DATING_INTRO_NOTE_MAX);
}

export function datingGenderSetupError() {
  return new HttpError(400, DATING_GENDER_SETUP_MESSAGE, DATING_GENDER_SETUP_CODE, { needsGenderSetup: true });
}

export function profileNeedsGenderSetup(profile: { gender?: string | null; interestedIn?: string | null } | null | undefined) {
  if (!profile) return true;
  return !datingGenderSetupComplete(profile.gender, profile.interestedIn);
}

function interestedInTokens(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [trimmed];
    } catch {
      return trimmed.split(",");
    }
  }
  return trimmed.split(",");
}

function requireDatingGenderFields(body: { gender?: unknown; interestedIn?: unknown }) {
  if (body.gender != null && String(body.gender).trim() && !parseDatingGender(body.gender)) {
    throw new HttpError(400, "Select Man, Woman, or Non-binary for your gender", "INVALID_GENDER");
  }
  const gender = parseDatingGender(body.gender);
  if (!gender) {
    throw new HttpError(400, "Select Man, Woman, or Non-binary for your gender", "INVALID_GENDER");
  }
  const tokens = interestedInTokens(body.interestedIn).map((item) => String(item).trim()).filter(Boolean);
  if (tokens.some((item) => !parseDatingGender(item))) {
    throw new HttpError(400, "Interested in must include only Men, Women, or Non-binary", "INVALID_INTERESTED_IN");
  }
  const interestedIn = parseDatingInterestedIn(body.interestedIn);
  if (!interestedIn.length) {
    throw new HttpError(400, "Select at least one gender you are interested in", "INTERESTED_IN_REQUIRED");
  }
  return { gender, interestedIn };
}

async function viewerDatingProfile(viewerId?: string | null) {
  if (!viewerId) return null;
  return prisma.datingProfile.findUnique({ where: { userId: viewerId } });
}

async function assertMutualDatingCompatibility(viewerId: string, candidateUserId: string) {
  const [viewer, candidate] = await Promise.all([
    prisma.datingProfile.findUnique({ where: { userId: viewerId } }),
    prisma.datingProfile.findUnique({ where: { userId: candidateUserId } }),
  ]);
  if (profileNeedsGenderSetup(viewer)) throw datingGenderSetupError();
  if (!candidate || profileNeedsGenderSetup(candidate) || !datingProfilesMutuallyCompatible(viewer!, candidate)) {
    throw new HttpError(404, "Dating profile not found");
  }
  return { viewer: viewer!, candidate };
}

export async function touchDatingActivity(userId: string) {
  await prisma.datingProfile.updateMany({
    where: { userId },
    data: { lastActiveAt: new Date() },
  });
}

async function blockedUserIds(viewerId?: string | null) {
  if (!viewerId) return new Set<string>();
  const blocks = await prisma.datingBlock.findMany({
    where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
    select: { blockerId: true, blockedId: true },
  });
  const hidden = new Set<string>();
  for (const block of blocks) {
    hidden.add(block.blockerId === viewerId ? block.blockedId : block.blockerId);
  }
  return hidden;
}

export async function isDatingBlocked(viewerId: string, otherId: string) {
  const block = await prisma.datingBlock.findFirst({
    where: {
      OR: [
        { blockerId: viewerId, blockedId: otherId },
        { blockerId: otherId, blockedId: viewerId },
      ],
    },
  });
  return Boolean(block);
}

export async function blockedDatingUserIds(viewerId?: string | null) {
  return blockedUserIds(viewerId);
}

function orderedDatingPair(a: string, b: string) {
  return a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };
}

export async function areDatingMatched(userId: string, otherId: string) {
  const [mine, theirs] = await Promise.all([
    prisma.datingAction.findUnique({
      where: { fromUserId_toUserId: { fromUserId: userId, toUserId: otherId } },
    }),
    prisma.datingAction.findUnique({
      where: { fromUserId_toUserId: { fromUserId: otherId, toUserId: userId } },
    }),
  ]);
  return mine?.action === "interested" && theirs?.action === "interested";
}

export async function ensureDatingMatch(userId: string, otherId: string) {
  if (userId === otherId) throw new HttpError(400, "You cannot open a chat with yourself");
  if (await isDatingBlocked(userId, otherId)) throw new HttpError(404, "Dating match not found");
  if (!(await areDatingMatched(userId, otherId))) throw new HttpError(404, "Dating match not found");
  const pair = orderedDatingPair(userId, otherId);
  return prisma.datingMatch.upsert({
    where: { userAId_userBId: pair },
    update: {},
    create: pair,
  });
}

export async function serializeDatingProfile(
  profile: {
    id: string;
    userId: string;
    bio: string;
    age: number;
    interests: string;
    intentTags: string;
    lookingFor: string;
    gender?: string;
    interestedIn?: string;
    promptQuestion: string;
    promptAnswer: string;
    country: string;
    city: string;
    county: string;
    lastActiveAt: Date;
    dateOfBirth?: string;
    photos: Array<{ id: string; mimeType: string; isPrimary: boolean; sortOrder: number }>;
    user: { name: string; verifiedBadge: boolean };
  },
  viewerId?: string | null,
  introNote?: string | null,
): Promise<DatingProfileDto> {
  const photos = [...profile.photos].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder);
  let viewerAction: "interested" | "pass" | null = null;
  let matched = false;
  let interestedInYou = false;
  let note = introNote ?? null;
  if (viewerId && viewerId !== profile.userId) {
    const [mine, theirs] = await Promise.all([
      prisma.datingAction.findUnique({
        where: { fromUserId_toUserId: { fromUserId: viewerId, toUserId: profile.userId } },
      }),
      prisma.datingAction.findUnique({
        where: { fromUserId_toUserId: { fromUserId: profile.userId, toUserId: viewerId } },
      }),
    ]);
    viewerAction = mine?.action === "interested" || mine?.action === "pass" ? mine.action : null;
    interestedInYou = theirs?.action === "interested";
    matched = viewerAction === "interested" && interestedInYou;
    if (!note) note = theirs?.introNote || mine?.introNote || null;
  }
  return {
    id: profile.id,
    userId: profile.userId,
    name: profile.user.name,
    age: (() => {
      const computed = profile.dateOfBirth ? ageFromDateOfBirth(profile.dateOfBirth) : profile.age;
      return computed != null && computed >= DATING_MIN_AGE ? computed : null;
    })(),
    bio: profile.bio,
    interests: parseJsonArray(profile.interests),
    intentTags: parseJsonArray(profile.intentTags),
    lookingFor: profile.lookingFor,
    gender: parseDatingGender(profile.gender) || "",
    interestedIn: parseDatingInterestedIn(profile.interestedIn),
    needsGenderSetup: profileNeedsGenderSetup(profile),
    promptQuestion: profile.promptQuestion,
    promptAnswer: profile.promptAnswer,
    country: profile.country,
    city: profile.city,
    county: profile.county,
    verifiedBadge: profile.user.verifiedBadge,
    lastActiveAt: profile.lastActiveAt.toISOString(),
    activityLabel: datingActivityLabel(profile.lastActiveAt),
    photos: photos.map((photo) => ({
      id: photo.id,
      url: `/api/dating/photos/${photo.id}`,
      mimeType: photo.mimeType,
      isPrimary: photo.isPrimary,
      sortOrder: photo.sortOrder,
    })),
    viewerAction,
    matched,
    interestedInYou,
    introNote: note,
  };
}

async function serializeDatingLiker(
  user: { id: string; name: string; bio: string; city: string; country: string; verifiedBadge: boolean },
  viewerId: string,
  introNote?: string | null,
): Promise<DatingProfileDto> {
  const mine = await prisma.datingAction.findUnique({
    where: { fromUserId_toUserId: { fromUserId: viewerId, toUserId: user.id } },
  });
  const viewerAction = mine?.action === "interested" || mine?.action === "pass" ? mine.action : null;
  return {
    id: user.id,
    userId: user.id,
    name: user.name,
    age: null,
    bio: user.bio || "",
    interests: [],
    intentTags: [],
    lookingFor: "",
    gender: "",
    interestedIn: [],
    needsGenderSetup: true,
    promptQuestion: "",
    promptAnswer: "",
    country: user.country,
    city: user.city,
    county: "",
    verifiedBadge: user.verifiedBadge,
    lastActiveAt: new Date().toISOString(),
    activityLabel: "Active recently",
    photos: [],
    viewerAction,
    matched: viewerAction === "interested",
    interestedInYou: true,
    introNote: introNote || mine?.introNote || null,
  };
}

const profileInclude = {
  user: {
    select: {
      name: true,
      verifiedBadge: true,
      suspended: true,
      latitude: true,
      longitude: true,
      postalCode: true,
      city: true,
      country: true,
    },
  },
  photos: true,
} as const;

function locationScore(
  profile: { country: string; city: string; county: string },
  viewer?: { country: string; city: string; county: string } | null,
) {
  if (!viewer) return 0;
  let score = 0;
  if (viewer.county && profile.county && viewer.county.toLowerCase() === profile.county.toLowerCase()) score += 4;
  if (viewer.city && profile.city && viewer.city.toLowerCase() === profile.city.toLowerCase()) score += 2;
  if (viewer.country && profile.country && viewer.country.toLowerCase() === profile.country.toLowerCase()) score += 1;
  return score;
}

export async function listDatingProfiles(opts: {
  viewerId?: string | null;
  country?: string;
  city?: string;
  county?: string;
  minAge?: number;
  maxAge?: number;
  intent?: string;
  verified?: boolean;
  activeRecently?: boolean;
  lat?: string;
  lng?: string;
  radiusMiles?: string;
}): Promise<{ profiles: DatingProfileDto[]; needsGenderSetup: boolean }> {
  if (opts.viewerId) await touchDatingActivity(opts.viewerId);
  const viewerProfile = await viewerDatingProfile(opts.viewerId);
  const needsGenderSetup = Boolean(opts.viewerId) && profileNeedsGenderSetup(viewerProfile);
  if (!opts.viewerId || needsGenderSetup) {
    return { profiles: [], needsGenderSetup };
  }
  const acted = await prisma.datingAction.findMany({
    where: { fromUserId: opts.viewerId, action: { in: ["pass", "interested"] } },
    select: { toUserId: true },
  });
  const hidden = new Set(acted.map((item) => item.toUserId));
  hidden.add(opts.viewerId);
  for (const id of await blockedUserIds(opts.viewerId)) hidden.add(id);
  const freshAfter = new Date(Date.now() - DATING_INACTIVE_HIDE_DAYS * 24 * 60 * 60 * 1000);
  const recentAfter = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const minAge = Number.isInteger(opts.minAge) ? Math.max(DATING_MIN_AGE, opts.minAge as number) : DATING_MIN_AGE;
  const maxAge = Number.isInteger(opts.maxAge) ? Math.min(DATING_MAX_AGE, opts.maxAge as number) : DATING_MAX_AGE;
  const profiles = await prisma.datingProfile.findMany({
    where: {
      active: true,
      user: {
        suspended: false,
        ...(opts.verified ? { verifiedBadge: true } : {}),
      },
      lastActiveAt: { gte: opts.activeRecently ? recentAfter : freshAfter },
      country: opts.country || undefined,
      city: opts.city ? { contains: opts.city } : undefined,
      county: opts.county ? { contains: opts.county } : undefined,
      userId: hidden.size ? { notIn: [...hidden] } : undefined,
      age: { gte: minAge, lte: maxAge },
    },
    include: profileInclude,
  });
  const intent = (opts.intent || "").trim();
  const filtered = profiles.filter((profile) => {
    if (profileNeedsGenderSetup(profile)) return false;
    if (!datingProfilesMutuallyCompatible(viewerProfile!, profile)) return false;
    if (intent && !parseJsonArray(profile.intentTags).includes(intent)) return false;
    return true;
  });
  filtered.sort((a, b) => {
    const locationDelta = locationScore(b, viewerProfile) - locationScore(a, viewerProfile);
    if (locationDelta) return locationDelta;
    return b.lastActiveAt.getTime() - a.lastActiveAt.getTime();
  });
  const serialized = await Promise.all(filtered.map((profile) => serializeDatingProfile(profile, opts.viewerId)));
  const viewerGeo = parseViewerGeo({ lat: opts.lat, lng: opts.lng, radiusMiles: opts.radiusMiles });
  return {
    needsGenderSetup: false,
    profiles: applyDistance(
      serialized.map((profile, index) => ({ profile, record: filtered[index]! })),
      viewerGeo,
      (item) =>
        pointFromRecord(item.record) ||
        pointFromRecord({
          ...item.record.user,
          city: item.record.city || item.record.user.city,
          country: item.record.country || item.record.user.country,
          county: item.record.county,
        }),
    ).map((item) => ({ ...item.profile, distanceMiles: item.distanceMiles })),
  };
}

export async function getDatingProfileByUserId(userId: string, viewerId?: string | null) {
  if (viewerId && viewerId !== userId && (await isDatingBlocked(viewerId, userId))) return null;
  const profile = await prisma.datingProfile.findUnique({
    where: { userId },
    include: profileInclude,
  });
  if (!profile || !profile.active || profile.user.suspended) return null;
  if (viewerId && viewerId !== userId) {
    const matched = await areDatingMatched(viewerId, userId);
    if (!matched) {
      const viewer = await viewerDatingProfile(viewerId);
      if (profileNeedsGenderSetup(viewer) || profileNeedsGenderSetup(profile) || !datingProfilesMutuallyCompatible(viewer!, profile)) {
        return null;
      }
    }
  }
  return serializeDatingProfile(profile, viewerId);
}

export async function upsertDatingProfile(
  user: User,
  body: {
    bio?: string;
    age?: number;
    dateOfBirth?: string;
    interests?: unknown;
    intentTags?: unknown;
    lookingFor?: string;
    gender?: unknown;
    interestedIn?: unknown;
    promptQuestion?: string;
    promptAnswer?: string;
    country?: string;
    city?: string;
    county?: string;
    latitude?: number | null;
    longitude?: number | null;
    active?: boolean;
  },
) {
  const dateOfBirth = (body.dateOfBirth || user.dateOfBirth || "").trim();
  if (!isAdultDateOfBirth(dateOfBirth) || !user.ageVerifiedAt) {
    throw datingAgeRestrictedError();
  }
  const age = ageFromDateOfBirth(dateOfBirth);
  if (age == null || age < DATING_MIN_AGE || age > DATING_MAX_AGE) {
    throw datingAgeRestrictedError();
  }
  const { gender, interestedIn } = requireDatingGenderFields(body);
  const existing = await prisma.datingProfile.findUnique({
    where: { userId: user.id },
    select: { latitude: true, longitude: true },
  });
  const data = {
    bio: (body.bio ?? user.bio ?? "").trim(),
    age,
    dateOfBirth,
    ageVerifiedAt: user.ageVerifiedAt,
    interests: JSON.stringify(normalizeInterests(body.interests)),
    intentTags: JSON.stringify(normalizeIntentTags(body.intentTags)),
    lookingFor: (body.lookingFor || "").trim(),
    gender,
    interestedIn: JSON.stringify(interestedIn),
    promptQuestion: (body.promptQuestion || "").trim(),
    promptAnswer: (body.promptAnswer || "").trim(),
    country: (body.country || user.country || "US").toUpperCase(),
    city: (body.city || user.city || "").trim(),
    county: (body.county || "").trim(),
    ...storedCoordinates({
      latitude: body.latitude ?? existing?.latitude,
      longitude: body.longitude ?? existing?.longitude,
      city: (body.city || user.city || "").trim(),
      country: (body.country || user.country || "US").toUpperCase(),
      county: (body.county || "").trim(),
      postalCode: user.postalCode,
    }),
    active: body.active ?? true,
    lastActiveAt: new Date(),
  };
  const profile = await prisma.datingProfile.upsert({
    where: { userId: user.id },
    update: data,
    create: { userId: user.id, ...data },
    include: profileInclude,
  });
  return serializeDatingProfile(profile, user.id);
}

export async function saveDatingPhoto(opts: {
  user: User;
  mimeType: string;
  buffer: Buffer;
  sfwConfirmed: boolean;
}) {
  if (!opts.sfwConfirmed) {
    throw new HttpError(400, "Confirm these photos are of you before uploading");
  }
  const sniffed = sniffDatingImage(opts.buffer);
  if (!sniffed) throw new HttpError(400, "Dating photos must be JPEG, PNG, or WebP images");
  if (opts.buffer.length < 24) throw new HttpError(400, "Photo file is empty");
  if (opts.buffer.length > DATING_PHOTO_MAX_BYTES) throw new HttpError(400, "Each photo must be under 4.5 MB");
  const profile = await prisma.datingProfile.findUnique({
    where: { userId: opts.user.id },
    include: { photos: true },
  });
  if (!profile) throw new HttpError(400, "Create a Dating profile before uploading photos");
  if (profile.photos.length >= DATING_PHOTO_LIMIT) {
    throw new HttpError(400, "Dating profiles can include up to 6 photos");
  }
  const filePath = await storePhotoObject({
    jobId: `dating-${profile.id}`,
    mimeType: sniffed,
    buffer: opts.buffer,
  });
  const photo = await prisma.datingPhoto.create({
    data: {
      profileId: profile.id,
      mimeType: sniffed,
      filePath,
      sortOrder: profile.photos.length,
      isPrimary: profile.photos.length === 0,
    },
  });
  await touchDatingActivity(opts.user.id);
  return photo;
}

export async function saveDatingDataUrl(user: User, dataUrl: string, sfwConfirmed: boolean) {
  const match = DATA_URL.exec(dataUrl.trim());
  if (!match) throw new HttpError(400, "Photos must be JPEG, PNG, or WebP data URLs");
  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  return saveDatingPhoto({ user, mimeType: match[1], buffer, sfwConfirmed });
}

export async function setPrimaryDatingPhoto(userId: string, photoId: string) {
  const profile = await prisma.datingProfile.findUnique({ where: { userId }, include: { photos: true } });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  const photo = profile.photos.find((item) => item.id === photoId);
  if (!photo) throw new HttpError(404, "Photo not found");
  await prisma.datingPhoto.updateMany({ where: { profileId: profile.id }, data: { isPrimary: false } });
  await prisma.datingPhoto.update({ where: { id: photo.id }, data: { isPrimary: true } });
}

export async function reorderDatingPhoto(userId: string, photoId: string, direction: "up" | "down") {
  const profile = await prisma.datingProfile.findUnique({ where: { userId }, include: { photos: true } });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  const photos = [...profile.photos].sort((a, b) => a.sortOrder - b.sortOrder);
  const index = photos.findIndex((item) => item.id === photoId);
  if (index < 0) throw new HttpError(404, "Photo not found");
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= photos.length) return;
  const current = photos[index];
  const other = photos[swapWith];
  await prisma.$transaction([
    prisma.datingPhoto.update({ where: { id: current.id }, data: { sortOrder: other.sortOrder } }),
    prisma.datingPhoto.update({ where: { id: other.id }, data: { sortOrder: current.sortOrder } }),
  ]);
}

export async function deleteDatingPhoto(userId: string, photoId: string) {
  const profile = await prisma.datingProfile.findUnique({ where: { userId }, include: { photos: true } });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  const photo = profile.photos.find((item) => item.id === photoId);
  if (!photo) throw new HttpError(404, "Photo not found");
  await prisma.datingPhoto.delete({ where: { id: photo.id } });
  await deleteStoredPhoto(photo.filePath);
  if (photo.isPrimary) {
    const next = await prisma.datingPhoto.findFirst({
      where: { profileId: profile.id },
      orderBy: { sortOrder: "asc" },
    });
    if (next) await prisma.datingPhoto.update({ where: { id: next.id }, data: { isPrimary: true } });
  }
}

export async function recordDatingAction(
  fromUser: User,
  toUserId: string,
  action: "interested" | "pass",
  introNote = "",
) {
  if (fromUser.id === toUserId) throw new HttpError(400, "You cannot like or pass your own Dating profile");
  if (await isDatingBlocked(fromUser.id, toUserId)) throw new HttpError(404, "Dating profile not found");
  if (action === "interested") {
    await assertMutualDatingCompatibility(fromUser.id, toUserId);
  } else {
    const viewer = await viewerDatingProfile(fromUser.id);
    if (profileNeedsGenderSetup(viewer)) throw datingGenderSetupError();
  }
  const target = await prisma.datingProfile.findUnique({
    where: { userId: toUserId },
    include: { user: true },
  });
  const incomingLike = await prisma.datingAction.findUnique({
    where: { fromUserId_toUserId: { fromUserId: toUserId, toUserId: fromUser.id } },
  });
  const targetUser = target?.user || (await prisma.user.findUnique({ where: { id: toUserId } }));
  const profileReady = Boolean(target?.active && target.user && !target.user.suspended);
  const likedYou = incomingLike?.action === "interested";
  if (!targetUser || targetUser.suspended || (!profileReady && !likedYou)) {
    throw new HttpError(404, "Dating profile not found");
  }
  const note = action === "interested" ? normalizeIntroNote(introNote) : "";
  if (note && !isMembershipActive(fromUser)) {
    throw new HttpError(
      402,
      "An active Bunny membership is required to send an intro note",
      "MEMBERSHIP_REQUIRED",
    );
  }
  const previous = await prisma.datingAction.findUnique({
    where: { fromUserId_toUserId: { fromUserId: fromUser.id, toUserId } },
  });
  const saved = await prisma.datingAction.upsert({
    where: { fromUserId_toUserId: { fromUserId: fromUser.id, toUserId } },
    update: { action, introNote: note },
    create: { fromUserId: fromUser.id, toUserId, action, introNote: note },
  });
  await touchDatingActivity(fromUser.id);
  const reverse = await prisma.datingAction.findUnique({
    where: { fromUserId_toUserId: { fromUserId: toUserId, toUserId: fromUser.id } },
  });
  const matched = action === "interested" && reverse?.action === "interested";
  if (matched) await ensureDatingMatch(fromUser.id, toUserId);
  if (action === "interested" && previous?.action !== "interested") {
    const icebreaker = note ? `Intro note: ${note}` : "";
    if (targetUser.notifyEmail !== false) {
      await notifyUsers(
        [targetUser.email],
        matched ? "You have a Dating match on Bunny" : "Someone is interested in your Dating profile",
        [
          matched
            ? `${fromUser.name} is also interested in connecting on Bunny Dating.`
            : `${fromUser.name} is interested in your Dating profile.`,
          icebreaker,
          "Open Bunny Dating to view the profile. Seeing who liked you is free.",
          matched
            ? "Open the private chat for this match. Sending messages uses a Bunny membership ($0.99 USD/month + applicable taxes)."
            : "Activate a Bunny membership ($0.99 USD/month + applicable taxes) to send messages in a private match chat.",
          "This alert does not include phone numbers, email addresses, or other contact details.",
        ].filter(Boolean).join("\n"),
      );
    }
    if (matched && fromUser.notifyEmail !== false) {
      await notifyUsers(
        [fromUser.email],
        "You have a Dating match on Bunny",
        [
          `${targetUser.name} is also interested in connecting on Bunny Dating.`,
          reverse?.introNote ? `Their intro note: ${reverse.introNote}` : "",
          "Open the private chat for this match. Sending messages uses a Bunny membership ($0.99 USD/month + applicable taxes).",
        ].filter(Boolean).join("\n"),
      );
    }
  }
  return {
    action: saved.action,
    matched,
    introNote: saved.introNote || null,
    chatUserId: matched ? toUserId : null,
  };
}

export async function rewindLastDatingPass(user: User) {
  const lastPass = await prisma.datingAction.findFirst({
    where: { fromUserId: user.id, action: "pass" },
    orderBy: { updatedAt: "desc" },
  });
  if (!lastPass) throw new HttpError(400, "There is no recent pass to rewind");
  await prisma.datingAction.delete({ where: { id: lastPass.id } });
  await touchDatingActivity(user.id);
  const profile = await getDatingProfileByUserId(lastPass.toUserId, user.id);
  return { undoneUserId: lastPass.toUserId, profile };
}

export async function blockDatingProfile(blocker: User, blockedId: string) {
  if (blocker.id === blockedId) throw new HttpError(400, "You cannot block your own Dating profile");
  const target = await prisma.datingProfile.findUnique({ where: { userId: blockedId } });
  if (!target) throw new HttpError(404, "Dating profile not found");
  await prisma.datingBlock.upsert({
    where: { blockerId_blockedId: { blockerId: blocker.id, blockedId } },
    update: {},
    create: { blockerId: blocker.id, blockedId },
  });
  await prisma.datingAction.upsert({
    where: { fromUserId_toUserId: { fromUserId: blocker.id, toUserId: blockedId } },
    update: { action: "pass", introNote: "" },
    create: { fromUserId: blocker.id, toUserId: blockedId, action: "pass" },
  });
  return { blocked: true };
}

export async function reportDatingProfile(
  reporter: User,
  reportedId: string,
  reason: string,
  details: string,
  block = false,
) {
  if (reporter.id === reportedId) throw new HttpError(400, "You cannot report your own Dating profile");
  const target = await prisma.datingProfile.findUnique({ where: { userId: reportedId } });
  if (!target) throw new HttpError(404, "Dating profile not found");
  const report = await prisma.datingReport.create({
    data: {
      reporterId: reporter.id,
      reportedId,
      reason: reason.trim() || "safety",
      details: details.trim(),
    },
  });
  if (block) await blockDatingProfile(reporter, reportedId);
  if (reason.trim().toLowerCase() === "underage") {
    await prisma.datingProfile.updateMany({
      where: { userId: reportedId },
      data: { active: false },
    });
    await writeSecurityAudit({
      actorId: reporter.id,
      action: "dating_underage_report",
      targetType: "dating_profile",
      targetId: reportedId,
      details: "Underage report deactivated the Dating profile for review.",
    });
  }
  return report;
}

export async function listDatingLikes(userId: string) {
  await touchDatingActivity(userId);
  const hidden = await blockedUserIds(userId);
  const likes = await prisma.datingAction.findMany({
    where: { toUserId: userId, action: "interested" },
    include: {
      fromUser: {
        include: {
          datingProfile: { include: { user: { select: { name: true, verifiedBadge: true, suspended: true } }, photos: true } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
  const outgoing = await prisma.datingAction.findMany({
    where: { fromUserId: userId, action: "interested" },
    select: { toUserId: true },
  });
  const matchedIds = new Set(outgoing.map((item) => item.toUserId));
  const viewer = await viewerDatingProfile(userId);
  const profiles = [];
  for (const like of likes) {
    if (hidden.has(like.fromUserId) || like.fromUser.suspended || matchedIds.has(like.fromUserId)) continue;
    if (profileNeedsGenderSetup(viewer) || profileNeedsGenderSetup(like.fromUser.datingProfile)) continue;
    if (!datingProfilesMutuallyCompatible(viewer!, like.fromUser.datingProfile!)) continue;
    if (like.fromUser.datingProfile?.active) {
      profiles.push(await serializeDatingProfile(like.fromUser.datingProfile, userId, like.introNote || null));
    }
  }
  return profiles;
}

export async function listDatingMatches(userId: string) {
  await touchDatingActivity(userId);
  const hidden = await blockedUserIds(userId);
  const outgoing = await prisma.datingAction.findMany({
    where: { fromUserId: userId, action: "interested" },
    select: { toUserId: true, introNote: true },
  });
  const incoming = await prisma.datingAction.findMany({
    where: {
      toUserId: userId,
      action: "interested",
      fromUserId: { in: outgoing.map((item) => item.toUserId) },
    },
    include: {
      fromUser: {
        include: {
          datingProfile: { include: { user: { select: { name: true, verifiedBadge: true, suspended: true } }, photos: true } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
  const notes = new Map(outgoing.map((item) => [item.toUserId, item.introNote]));
  const profiles = [];
  for (const match of incoming) {
    if (hidden.has(match.fromUserId) || match.fromUser.suspended) continue;
    if (match.fromUser.datingProfile?.active) {
      profiles.push(
        await serializeDatingProfile(
          match.fromUser.datingProfile,
          userId,
          match.introNote || notes.get(match.fromUserId) || null,
        ),
      );
    } else {
      profiles.push(await serializeDatingLiker(match.fromUser, userId, match.introNote || notes.get(match.fromUserId) || null));
    }
  }
  return profiles;
}

export async function unmatchDatingUsers(userId: string, otherId: string) {
  if (userId === otherId) throw new HttpError(400, "You cannot unmatch yourself");
  const pair = orderedDatingPair(userId, otherId);
  const match = await prisma.datingMatch.findUnique({
    where: { userAId_userBId: pair },
  });
  if (!match) throw new HttpError(404, "Dating match not found");
  await prisma.datingMessage.deleteMany({ where: { matchId: match.id } });
  await prisma.datingMatch.delete({ where: { id: match.id } });
  await prisma.datingAction.deleteMany({
    where: {
      OR: [
        { fromUserId: userId, toUserId: otherId },
        { fromUserId: otherId, toUserId: userId },
      ],
    },
  });
  return { unmatched: true };
}

export async function deleteOwnDatingProfile(userId: string) {
  const profile = await prisma.datingProfile.findUnique({ where: { userId } });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  await removeDatingData(userId);
  return { deleted: true };
}

export async function removeDatingData(userId: string) {
  const profile = await prisma.datingProfile.findUnique({
    where: { userId },
    include: { photos: true },
  });
  if (profile) {
    for (const photo of profile.photos) {
      await deleteStoredPhoto(photo.filePath);
    }
    await prisma.datingProfile.delete({ where: { id: profile.id } });
  }
  await prisma.datingAction.deleteMany({ where: { OR: [{ fromUserId: userId }, { toUserId: userId }] } });
  await prisma.datingReport.deleteMany({ where: { OR: [{ reporterId: userId }, { reportedId: userId }] } });
  await prisma.datingBlock.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
  const matches = await prisma.datingMatch.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    select: { id: true },
  });
  if (matches.length) {
    await prisma.datingMessage.deleteMany({ where: { matchId: { in: matches.map((item) => item.id) } } });
    await prisma.datingMatch.deleteMany({ where: { id: { in: matches.map((item) => item.id) } } });
  }
  await prisma.datingMessage.deleteMany({ where: { senderId: userId } });
}
