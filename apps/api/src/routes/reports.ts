import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/http.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { reportRateLimit } from "../lib/rateLimit.js";
import { createPlatformReport, REPORT_REASONS, REPORT_TARGET_TYPES } from "../lib/reports.js";

export const reportsRouter = Router();

reportsRouter.post(
  "/",
  requireAuth,
  reportRateLimit,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z
      .object({
        targetType: z.enum(REPORT_TARGET_TYPES),
        targetId: z.string().min(1),
        reason: z.enum(REPORT_REASONS),
        details: z.string().max(1200).optional(),
      })
      .parse(req.body ?? {});
    const report = await createPlatformReport({
      reporterId: user.id,
      targetType: body.targetType,
      targetId: body.targetId,
      reason: body.reason,
      details: body.details,
    });
    res.status(201).json({ report: { id: report.id, status: report.status } });
  }),
);
