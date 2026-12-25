import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { asyncHandler } from "../lib/http.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { optionalAuth, type AuthedRequest } from "../middleware/auth.js";

export const partnersRouter = Router();

const inquiryRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: "Too many partnership inquiries. Please wait and try again.",
});

const inquirySchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  company: z.string().trim().max(120).optional(),
  kind: z.enum(["advertising", "brand", "local", "other"]).optional(),
  message: z.string().trim().min(12).max(2000),
});

partnersRouter.post(
  "/inquiries",
  inquiryRateLimit,
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = inquirySchema.parse(req.body ?? {});
    const inquiry = await prisma.partnerInquiry.create({
      data: {
        userId: (req as AuthedRequest).user?.id,
        name: body.name,
        email: body.email.toLowerCase(),
        company: body.company || "",
        kind: body.kind || "advertising",
        message: body.message,
      },
    });
    res.status(201).json({
      ok: true,
      inquiry: { id: inquiry.id, createdAt: inquiry.createdAt.toISOString() },
    });
  }),
);
