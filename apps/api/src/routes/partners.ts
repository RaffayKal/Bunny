import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { asyncHandler } from "../lib/http.js";
import { createRateLimiter } from "../lib/rateLimit.js";

export const partnersRouter = Router();

const inquiryRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 8,
  message: "Too many partnership inquiries. Please wait and try again.",
});

partnersRouter.post(
  "/inquiries",
  inquiryRateLimit,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        name: z.string().min(2).max(80),
        email: z.string().email().max(120),
        company: z.string().max(120).optional(),
        inquiryType: z.enum(["advertising", "brand", "local", "other"]).optional(),
        message: z.string().min(12).max(2000),
      })
      .parse(req.body ?? {});
    const inquiry = await prisma.partnerInquiry.create({
      data: {
        name: body.name.trim(),
        email: body.email.trim().toLowerCase(),
        company: body.company?.trim() || "",
        inquiryType: body.inquiryType || "advertising",
        message: body.message.trim(),
      },
    });
    res.status(201).json({
      ok: true,
      inquiry: { id: inquiry.id, createdAt: inquiry.createdAt.toISOString() },
    });
  }),
);
