import { Router } from "express";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { listNotifications } from "../lib/notifications.js";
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
  "/hire-interests/:id/dismiss",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const interest = await prisma.hireInterest.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!interest || interest.helperId !== user.id) throw new HttpError(404, "Interest not found");
    await prisma.hireInterest.update({ where: { id: interest.id }, data: { status: "dismissed" } });
    res.json({ ok: true });
  }),
);
