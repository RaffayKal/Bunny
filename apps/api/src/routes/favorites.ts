import { Router } from "express";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { toHelperListing } from "../lib/helpers.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const favoritesRouter = Router();

favoritesRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const favorites = await prisma.favorite.findMany({
      where: { hirerId: (req as AuthedRequest).user.id },
      include: { helper: { include: { services: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      favorites: await Promise.all(favorites.map((item) => toHelperListing(item.helper))),
    });
  }),
);

favoritesRouter.post(
  "/:helperId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const helperId = routeParam(req.params.helperId);
    if (helperId === user.id) throw new HttpError(400, "You cannot favorite yourself");
    const helper = await prisma.user.findUnique({ where: { id: helperId } });
    if (!helper) throw new HttpError(404, "Helper not found");
    await prisma.favorite.upsert({
      where: { hirerId_helperId: { hirerId: user.id, helperId } },
      update: {},
      create: { hirerId: user.id, helperId },
    });
    res.status(201).json({ ok: true, favorited: true });
  }),
);

favoritesRouter.delete(
  "/:helperId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    await prisma.favorite.deleteMany({
      where: { hirerId: user.id, helperId: routeParam(req.params.helperId) },
    });
    res.json({ ok: true, favorited: false });
  }),
);
