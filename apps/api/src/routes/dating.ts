import { Router } from "express";
import { z } from "zod";
import { DATING_INTRO_NOTE_MAX, DATING_INTENT_TAGS } from "@bunny/shared";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import {
  blockDatingProfile,
  deleteDatingPhoto,
  getDatingProfileByUserId,
  listDatingLikes,
  listDatingMatches,
  listDatingProfiles,
  recordDatingAction,
  reportDatingProfile,
  rewindLastDatingPass,
  saveDatingDataUrl,
  saveDatingPhoto,
  serializeDatingProfile,
  setPrimaryDatingPhoto,
  upsertDatingProfile,
} from "../lib/dating.js";
import { readStoredPhoto } from "../lib/storage.js";
import { maybePhotoUpload, uploadedFiles } from "../lib/upload.js";
import { uploadRateLimit } from "../lib/rateLimit.js";
import { assertNoDatingContactInfo } from "../lib/contactFilter.js";
import { assertNoProhibitedServices } from "../lib/marketplacePolicy.js";
import {
  getDatingChatForMatch,
  listDatingChats,
  listDatingMessages,
  sendDatingMessage,
} from "../lib/datingChat.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const datingRouter = Router();

const profileSchema = z.object({
  bio: z.string().max(800).optional(),
  age: z.number().int().min(18).max(99),
  interests: z.union([z.array(z.string()), z.string()]).optional(),
  intentTags: z.union([z.array(z.enum(DATING_INTENT_TAGS)), z.string()]).optional(),
  lookingFor: z.string().max(240).optional(),
  promptQuestion: z.string().max(160).optional(),
  promptAnswer: z.string().max(400).optional(),
  country: z.string().length(2).optional(),
  city: z.string().max(80).optional(),
  county: z.string().max(80).optional(),
  active: z.boolean().optional(),
});

datingRouter.get(
  "/",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
    const county = typeof req.query.county === "string" ? req.query.county.trim() : "";
    const viewerId = (req as AuthedRequest).user?.id;
    res.json({
      profiles: await listDatingProfiles({ viewerId, country, city, county }),
    });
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
    res.json({ profile: profile ? await serializeDatingProfile(profile, user.id) : null });
  }),
);

datingRouter.put(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = profileSchema.parse(req.body);
    const interests = Array.isArray(body.interests) ? body.interests.join(" ") : body.interests;
    assertNoDatingContactInfo(user.name, user.bio, body.bio, interests, body.lookingFor, body.promptQuestion, body.promptAnswer);
    assertNoProhibitedServices(body.bio, interests, body.lookingFor, body.promptQuestion, body.promptAnswer);
    res.json({ profile: await upsertDatingProfile(user, body) });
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
    const body = z.object({ isPrimary: z.boolean().optional() }).parse(req.body);
    if (body.isPrimary) await setPrimaryDatingPhoto(user.id, routeParam(req.params.id));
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
  optionalAuth,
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
    res.setHeader("Cache-Control", hidden ? "private, max-age=60" : "public, max-age=3600");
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

datingRouter.get(
  "/chats",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ chats: await listDatingChats(user) });
  }),
);

datingRouter.get(
  "/chats/:userId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ chat: await getDatingChatForMatch(user, routeParam(req.params.userId)) });
  }),
);

datingRouter.get(
  "/chats/:userId/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json(await listDatingMessages(user, routeParam(req.params.userId)));
  }),
);

datingRouter.post(
  "/chats/:userId/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ body: z.string().min(1).max(1000) }).parse(req.body ?? {});
    const message = await sendDatingMessage(user, routeParam(req.params.userId), body.body);
    res.status(201).json({ message });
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
  optionalAuth,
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
    const chat = await getDatingChatForMatch(user, targetId);
    res.json({
      ok: true,
      chat,
      otherUserId: targetId,
      href: `/dating/chat/${targetId}`,
    });
  }),
);
