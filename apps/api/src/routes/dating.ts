import { Router } from "express";
import { z } from "zod";
import { DATING_INTRO_NOTE_MAX, DATING_INTENT_TAGS, DATING_MAX_AGE, DATING_MIN_AGE } from "@bunny/shared";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import {
  blockDatingProfile,
  deleteDatingPhoto,
  deleteOwnDatingProfile,
  getDatingProfileByUserId,
  listDatingLikes,
  listDatingMatches,
  listDatingProfiles,
  recordDatingAction,
  reorderDatingPhoto,
  reportDatingProfile,
  rewindLastDatingPass,
  saveDatingDataUrl,
  saveDatingPhoto,
  serializeDatingProfile,
  setPrimaryDatingPhoto,
  unmatchDatingUsers,
  upsertDatingProfile,
} from "../lib/dating.js";
import { assertDatingAdult, datingAgeStatus, verifyDatingAge } from "../lib/datingAge.js";
import { readStoredPhoto } from "../lib/storage.js";
import { maybePhotoUpload, uploadedFiles } from "../lib/upload.js";
import { datingActionRateLimit, messageRateLimit, reportRateLimit, uploadRateLimit } from "../lib/rateLimit.js";
import { assertNoDatingContactInfo } from "../lib/contactFilter.js";
import { assertNoProhibitedServices } from "../lib/marketplacePolicy.js";
import { getDatingChat, listDatingChats, sendDatingChatMessage } from "../lib/datingChat.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const datingRouter = Router();

const profileSchema = z.object({
  bio: z.string().max(800).optional(),
  age: z.number().int().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  interests: z.union([z.array(z.string()), z.string()]).optional(),
  intentTags: z.union([z.array(z.enum(DATING_INTENT_TAGS)), z.string()]).optional(),
  lookingFor: z.string().max(240).optional(),
  gender: z.string().max(40).optional(),
  interestedIn: z.union([z.array(z.string()), z.string()]).optional(),
  promptQuestion: z.string().max(160).optional(),
  promptAnswer: z.string().max(400).optional(),
  country: z.string().length(2).optional(),
  city: z.string().max(80).optional(),
  county: z.string().max(80).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  active: z.boolean().optional(),
});

function parseOptionalInt(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function parseFlag(value: unknown) {
  return value === "true" || value === "1" || value === true;
}

async function requireDatingAdult(req: AuthedRequest) {
  const user = req.user;
  if (!user) {
    const { datingAgeRestrictedError } = await import("../lib/datingAge.js");
    throw datingAgeRestrictedError();
  }
  const fresh = await prisma.user.findUnique({ where: { id: user.id } });
  assertDatingAdult(fresh);
  return fresh!;
}

datingRouter.get(
  "/age-status",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    if (!user) {
      res.json({ verified: false, dateOfBirth: "", age: null, ageVerifiedAt: null, restricted: false, signedIn: false });
      return;
    }
    const fresh = await prisma.user.findUnique({ where: { id: user.id } });
    res.json({ ...datingAgeStatus(fresh), signedIn: true });
  }),
);

datingRouter.post(
  "/age-verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({
      dateOfBirth: z.string(),
      confirm18: z.boolean(),
    }).parse(req.body ?? {});
    const result = await verifyDatingAge(user, body.dateOfBirth, body.confirm18);
    res.json({
      verified: true,
      age: result.age,
      dateOfBirth: result.dateOfBirth,
      ageVerifiedAt: result.ageVerifiedAt,
    });
  }),
);

datingRouter.use(
  optionalAuth,
  asyncHandler(async (req, _res, next) => {
    await requireDatingAdult(req as AuthedRequest);
    next();
  }),
);

datingRouter.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    datingActionRateLimit(req, res, next);
    return;
  }
  next();
});

datingRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const county = typeof req.query.county === "string" ? req.query.county.trim() : "";
    const intent = typeof req.query.intent === "string" ? req.query.intent.trim() : "";
    const viewerId = (req as AuthedRequest).user?.id;
    res.json(await listDatingProfiles({
      viewerId,
      country,
      city,
      county,
      minAge: parseOptionalInt(req.query.minAge),
      maxAge: parseOptionalInt(req.query.maxAge),
      intent,
      verified: parseFlag(req.query.verified),
      activeRecently: parseFlag(req.query.activeRecently),
      lat: typeof req.query.lat === "string" ? req.query.lat : "",
      lng: typeof req.query.lng === "string" ? req.query.lng : "",
      radiusMiles: typeof req.query.radiusMiles === "string" ? req.query.radiusMiles : "",
    }));
  }),
);

datingRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const profile = await prisma.datingProfile.findUnique({
      where: { userId: user.id },
      include: { user: { select: { name: true, verifiedBadge: true, suspended: true } }, photos: true },
    });
    const serialized = profile ? await serializeDatingProfile(profile, user.id) : null;
    res.json({
      profile: serialized,
      needsGenderSetup: !serialized || serialized.needsGenderSetup,
    });
  }),
);

datingRouter.put(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await requireDatingAdult(req as AuthedRequest);
    const body = profileSchema.parse(req.body);
    const interests = Array.isArray(body.interests) ? body.interests.join(" ") : body.interests;
    assertNoDatingContactInfo(user.name, user.bio, body.bio, interests, body.lookingFor, body.promptQuestion, body.promptAnswer);
    assertNoProhibitedServices(body.bio, interests, body.lookingFor, body.promptQuestion, body.promptAnswer);
    res.json({ profile: await upsertDatingProfile(user, body) });
  }),
);

datingRouter.delete(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await deleteOwnDatingProfile(user.id));
  }),
);

datingRouter.post(
  "/me/photos",
  requireAuth,
  uploadRateLimit,
  maybePhotoUpload,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const sfwConfirmed = req.body?.sfwConfirmed === true || req.body?.sfwConfirmed === "true";
    const files = uploadedFiles(req);
    const dataUrls = Array.isArray(req.body?.photos) ? (req.body.photos as string[]) : [];
    if (!files.length && !dataUrls.length) throw new HttpError(400, "Add at least one photo");
    const saved = [];
    for (const file of files) {
      saved.push(await saveDatingPhoto({ user, mimeType: file.mimetype, buffer: file.buffer, sfwConfirmed }));
    }
    for (const dataUrl of dataUrls) {
      saved.push(await saveDatingDataUrl(user, dataUrl, sfwConfirmed));
    }
    const profile = await prisma.datingProfile.findUniqueOrThrow({
      where: { userId: user.id },
      include: { user: { select: { name: true, verifiedBadge: true, suspended: true } }, photos: true },
    });
    res.status(201).json({
      photos: saved.map((photo) => ({
        id: photo.id,
        url: `/api/dating/photos/${photo.id}`,
        mimeType: photo.mimeType,
        isPrimary: photo.isPrimary,
        sortOrder: photo.sortOrder,
      })),
      profile: await serializeDatingProfile(profile, user.id),
    });
  }),
);

datingRouter.patch(
  "/me/photos/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({
      isPrimary: z.boolean().optional(),
      direction: z.enum(["up", "down"]).optional(),
    }).parse(req.body);
    if (body.isPrimary) await setPrimaryDatingPhoto(user.id, routeParam(req.params.id));
    if (body.direction) await reorderDatingPhoto(user.id, routeParam(req.params.id), body.direction);
    const profile = await prisma.datingProfile.findUniqueOrThrow({
      where: { userId: user.id },
      include: { user: { select: { name: true, verifiedBadge: true, suspended: true } }, photos: true },
    });
    res.json({ profile: await serializeDatingProfile(profile, user.id) });
  }),
);

datingRouter.delete(
  "/me/photos/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    await deleteDatingPhoto(user.id, routeParam(req.params.id));
    const profile = await prisma.datingProfile.findUniqueOrThrow({
      where: { userId: user.id },
      include: { user: { select: { name: true, verifiedBadge: true, suspended: true } }, photos: true },
    });
    res.json({ profile: await serializeDatingProfile(profile, user.id) });
  }),
);

datingRouter.get(
  "/photos/:id",
  asyncHandler(async (req, res) => {
    const photo = await prisma.datingPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { profile: { include: { user: true } } },
    });
    const viewer = (req as AuthedRequest).user;
    const hidden = !photo || !photo.profile.active || photo.profile.user.suspended;
    if (!photo || (hidden && viewer?.id !== photo.profile.userId && !viewer?.isAdmin)) {
      throw new HttpError(404, "Photo not found");
    }
    const buffer = await readStoredPhoto(photo.filePath);
    res.setHeader("Content-Type", photo.mimeType);
    res.setHeader("Cache-Control", hidden ? "private, max-age=60" : "private, max-age=3600");
    res.send(buffer);
  }),
);

datingRouter.get(
  "/likes",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ profiles: await listDatingLikes(user.id) });
  }),
);

datingRouter.get(
  "/matches",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ profiles: await listDatingMatches(user.id) });
  }),
);

datingRouter.post(
  "/matches/:userId/unmatch",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await unmatchDatingUsers(user.id, routeParam(req.params.userId)));
  }),
);

datingRouter.delete(
  "/matches/:userId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await unmatchDatingUsers(user.id, routeParam(req.params.userId)));
  }),
);

datingRouter.get(
  "/chats",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ chats: await listDatingChats(user.id) });
  }),
);

datingRouter.get(
  "/chats/:userId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ chat: await getDatingChat(user, routeParam(req.params.userId)) });
  }),
);

datingRouter.post(
  "/chats/:userId/messages",
  requireAuth,
  messageRateLimit,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ body: z.string().min(1).max(2000) }).parse(req.body ?? {});
    res.status(201).json({ message: await sendDatingChatMessage(user, routeParam(req.params.userId), body.body) });
  }),
);

datingRouter.post(
  "/rewind",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await rewindLastDatingPass(user));
  }),
);

datingRouter.get(
  "/:userId",
  asyncHandler(async (req, res) => {
    const profile = await getDatingProfileByUserId(routeParam(req.params.userId), (req as AuthedRequest).user?.id);
    if (!profile) throw new HttpError(404, "Dating profile not found");
    res.json({ profile });
  }),
);

datingRouter.post(
  "/:userId/interested",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ introNote: z.string().max(DATING_INTRO_NOTE_MAX).optional() }).parse(req.body ?? {});
    assertNoDatingContactInfo(user.name, body.introNote);
    assertNoProhibitedServices(body.introNote);
    res.json(await recordDatingAction(user, routeParam(req.params.userId), "interested", body.introNote || ""));
  }),
);

datingRouter.post(
  "/:userId/pass",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await recordDatingAction(user, routeParam(req.params.userId), "pass"));
  }),
);

datingRouter.post(
  "/:userId/report",
  requireAuth,
  reportRateLimit,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({
      reason: z.string().min(2).max(80).optional(),
      details: z.string().max(800).optional(),
      block: z.boolean().optional(),
    }).parse(req.body ?? {});
    const report = await reportDatingProfile(
      user,
      routeParam(req.params.userId),
      body.reason || "safety",
      body.details || "",
      body.block !== false,
    );
    res.status(201).json({ report: { id: report.id, status: report.status }, blocked: body.block !== false });
  }),
);

datingRouter.post(
  "/:userId/block",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await blockDatingProfile(user, routeParam(req.params.userId)));
  }),
);

datingRouter.post(
  "/:userId/connect",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const targetId = routeParam(req.params.userId);
    const chat = await getDatingChat(user, targetId);
    res.json({
      ok: true,
      chatUserId: targetId,
      matchId: chat.matchId,
      href: `/dating/chat/${targetId}`,
    });
  }),
);
