import { Router } from "express";
import { prisma } from "../db.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { readPhotoFile } from "../lib/photos.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const photosRouter = Router();

photosRouter.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const photo = await prisma.jobPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    const user = (req as AuthedRequest).user;
    const allowed =
      user.isAdmin || user.id === photo.job.posterId || user.id === photo.job.hiredHelperId;
    if (!allowed) throw new HttpError(403, "You cannot view this photo");
    if (photo.hiddenFromUsers && !user.isAdmin) throw new HttpError(404, "Photo not found");
    const buffer = await readPhotoFile(photo.filePath);
    res.setHeader("Content-Type", photo.mimeType);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(buffer);
  }),
);
