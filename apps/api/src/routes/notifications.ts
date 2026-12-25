import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { dismissAllNotifications, dismissNotification, listNotifications } from "../lib/notifications.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const notificationsRouter = Router();

notificationsRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await listNotifications((req as AuthedRequest).user.id));
  }),
);

notificationsRouter.post(
  "/dismiss",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z.object({ id: z.string().min(1).max(120) }).parse(req.body ?? {});
    res.json(await dismissNotification(user.id, body.id));
  }),
);

notificationsRouter.post(
  "/dismiss-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await dismissAllNotifications((req as AuthedRequest).user.id));
  }),
);

notificationsRouter.post(
  "/hire-interests/:id/dismiss",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const interest = await prisma.hireInterest.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!interest || interest.helperId !== user.id) throw new HttpError(404, "Interest not found");
    await prisma.hireInterest.update({ where: { id: interest.id }, data: { status: "dismissed" } });
    await dismissNotification(user.id, `interest:${interest.id}`);
    res.json({ ok: true });
  }),
);
