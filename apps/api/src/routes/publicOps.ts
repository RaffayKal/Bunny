import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";

import { asyncHandler, HttpError } from "../lib/http.js";
import { authRateLimit } from "../lib/rateLimit.js";
import { optionalAuth, requireAuth, requireAuthAllowSuspended, type AuthedRequest } from "../middleware/auth.js";
import { acceptStaffInvite, createAppeal, createTicket } from "../lib/operator.js";

export const publicOpsRouter = Router();

publicOpsRouter.post(
  "/support/tickets",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({
      email: z.string().email().optional(),
      name: z.string().optional(),
      subject: z.string().min(3).max(160),
      message: z.string().min(3).max(4000),
    }).parse(req.body ?? {});
    const ticket = await createTicket({
      user: user || null,
      email: body.email || user?.email || "",
      name: body.name || user?.name || "",
      subject: body.subject,
      body: body.message,
    });
    res.status(201).json({ ticket: { id: ticket.id, status: ticket.status } });
  }),
);

publicOpsRouter.post(
  "/staff/accept",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = z.object({ token: z.string().min(10) }).parse(req.body ?? {});
    res.json(await acceptStaffInvite((req as AuthedRequest).user, body.token));
  }),
);

publicOpsRouter.post(
  "/appeals",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = z.object({
      email: z.string().email(),
      password: z.string().min(1),
      reason: z.string().min(8).max(2000),
    }).parse(req.body ?? {});
    const bcrypt = (await import("bcryptjs")).default;
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash)) || (!user.suspended && !user.banned)) {
      throw new HttpError(401, "Email or password is incorrect");
    }
    const appeal = await createAppeal(user, body.reason);
    res.status(201).json({ appeal: { id: appeal.id, status: appeal.status } });
  }),
);

publicOpsRouter.post(
  "/privacy/requests",
  requireAuthAllowSuspended,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ kind: z.enum(["export", "delete"]), note: z.string().max(800).optional() }).parse(req.body ?? {});
    const requestRow = await prisma.privacyRequest.create({
      data: { userId: user.id, kind: body.kind, note: body.note || "" },
    });
    res.status(201).json({ request: { id: requestRow.id, status: requestRow.status } });
  }),
);

publicOpsRouter.post(
  "/feedback",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ kind: z.string().optional(), body: z.string().min(4).max(2000) }).parse(req.body ?? {});
    const item = await prisma.feedbackItem.create({ data: { userId: user?.id || "", kind: body.kind || "feedback", body: body.body } });
    res.status(201).json({ feedback: { id: item.id } });
  }),
);

publicOpsRouter.post(
  "/surveys",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ score: z.number().int().min(0).max(10), comment: z.string().max(800).optional() }).parse(req.body ?? {});
    const item = await prisma.surveyResponse.create({ data: { userId: user?.id || "", score: body.score, comment: body.comment || "" } });
    res.status(201).json({ survey: { id: item.id } });
  }),
);

publicOpsRouter.post(
  "/waitlist",
  asyncHandler(async (req, res) => {
    const body = z.object({ email: z.string().email(), country: z.string().optional() }).parse(req.body ?? {});
    const item = await prisma.waitlistEntry.upsert({
      where: { email: body.email.toLowerCase() },
      update: { country: body.country || "" },
      create: { email: body.email.toLowerCase(), country: body.country || "" },
    });
    res.status(201).json({ entry: { id: item.id } });
  }),
);

publicOpsRouter.get(
  "/changelog",
  asyncHandler(async (_req, res) => {
    res.json({ entries: await prisma.changelogEntry.findMany({ where: { published: true }, orderBy: { createdAt: "desc" } }) });
  }),
);

publicOpsRouter.get(
  "/cms/:slug",
  asyncHandler(async (req, res) => {
    const document = await prisma.cmsDocument.findUnique({ where: { slug: String(req.params.slug) } });
    if (!document) return res.status(404).json({ error: "Page not found" });
    res.json({ document: { slug: document.slug, title: document.title, body: document.body, version: document.version } });
  }),
);

publicOpsRouter.get(
  "/notices",
  requireAuthAllowSuspended,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const notices = await prisma.inAppNotice.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 40 });
    res.json({ notices });
  }),
);
