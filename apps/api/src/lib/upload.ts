import type { NextFunction, Request, Response } from "express";
import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4_500_000, files: 6 },
});

export function maybePhotoUpload(req: Request, res: Response, next: NextFunction) {
  if (req.is("multipart/form-data")) {
    return upload.array("photos", 6)(req, res, next);
  }
  next();
}

export function uploadedFiles(req: Request) {
  const files = (req as Request & { files?: Express.Multer.File[] }).files || [];
  return files.map((file) => ({ mimetype: file.mimetype, buffer: file.buffer }));
}
