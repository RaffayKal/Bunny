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
  "/dismiss-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await dismissAllNotifications((req as AuthedRequest).user.id));
  }),
);

notificationsRouter.post(
  "/:id/dismiss",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const notificationId = decodeURIComponent(routeParam(req.params.id));
    if (!notificationId) throw new HttpError(400, "Notification id is required");
    await dismissNotification(user.id, notificationId);
    res.json({ ok: true });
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

notificationsRouter.patch(
  "/settings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = z.object({ notifyEmail: z.boolean().optional(), notifyInApp: z.boolean().optional() }).parse(req.body ?? {});
    const user = await prisma.user.update({
      where: { id: (req as AuthedRequest).user.id },
      data: {
        notifyEmail: body.notifyEmail,
        notifyInApp: body.notifyInApp,
      },
    });
    res.json({ notifyEmail: user.notifyEmail, notifyInApp: user.notifyInApp });
  }),
);
