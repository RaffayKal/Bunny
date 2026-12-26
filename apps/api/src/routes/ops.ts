import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../lib/http.js";
import { opsRateLimit } from "../lib/rateLimit.js";
import { runAssist } from "../lib/ai/router.js";
import { AI_INPUT_MAX_CHARS } from "../lib/ai/types.js";
import { optionalAuth, type AuthedRequest } from "../middleware/auth.js";
import { isMembershipActive } from "../lib/users.js";
import {
  OPS_CATEGORIES,
  OPS_SYSTEM_PROMPT,
  buildOpsPrompt,
  classifyOpsRequest,
  opsFallbackReply,
  persistOpsEscalation,
  type OpsTranscriptTurn,
} from "../lib/ops.js";

export const opsRouter = Router();

const historyTurn = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(AI_INPUT_MAX_CHARS),
  at: z.string().optional(),
});

const assistSchema = z.object({
  message: z.string().trim().min(1, "Enter a question or request").max(AI_INPUT_MAX_CHARS, "Keep Bunny Desk messages to 1,000 characters"),
  category: z.enum(OPS_CATEGORIES).optional(),
  history: z.array(historyTurn).max(24).optional(),
  contactEmail: z.string().trim().email("Enter a valid email").max(120).optional().or(z.literal("")),
  contactName: z.string().trim().max(80).optional(),
  requestOwner: z.boolean().optional(),
});

function canUseGrok(req: AuthedRequest) {
  const user = req.user;
  if (!user) return false;
  return Boolean(user.isAdmin || isMembershipActive(user));
}

opsRouter.post(
  "/assist",
  opsRateLimit,
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = assistSchema.parse(req.body ?? {});
    if (body.message.length > AI_INPUT_MAX_CHARS) {
      throw new HttpError(400, "Keep Bunny Desk messages to 1,000 characters");
    }
    const user = (req as AuthedRequest).user;
    const classification = classifyOpsRequest({
      message: body.message,
      category: body.category,
      requestOwner: body.requestOwner,
    });
    const prompt = buildOpsPrompt({
      message: body.message,
      history: body.history,
      category: body.category || classification.category,
    });
    const fallbackReply = opsFallbackReply({ message: body.message, classification });
    const result = await runAssist({
      mode: "chat",
      prompt,
      allowGrok: canUseGrok(req as AuthedRequest),
      systemPrompt: OPS_SYSTEM_PROMPT,
      fallbackReply,
    });

    const now = new Date().toISOString();
    const transcript: OpsTranscriptTurn[] = [
      ...(body.history || []).map((turn) => ({
        role: turn.role,
        text: turn.text,
        at: turn.at || now,
      })),
      { role: "user", text: body.message, at: now },
      { role: "assistant", text: result.reply, at: new Date().toISOString() },
    ];

    if (!classification.needsOwner) {
      res.json({
        reply: result.reply,
        escalated: false,
        category: classification.category,
        priority: classification.priority,
      });
      return;
    }

    const ticket = await persistOpsEscalation({
      user,
      contactEmail: body.contactEmail || undefined,
      contactName: body.contactName || undefined,
      classification,
      summary: `${body.message}\n\nBunny Desk: ${result.reply}`.slice(0, 2000),
      transcript,
    });

    const reply = `${result.reply}\n\nEscalated to the Bunny owner — Ticket #${ticket.id}.`;
    res.json({
      reply,
      escalated: true,
      ticketId: ticket.id,
      category: classification.category,
      priority: classification.priority,
    });
  }),
);
