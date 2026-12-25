import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../lib/http.js";
import { aiRateLimit } from "../lib/rateLimit.js";
import { runAssist } from "../lib/ai/router.js";
import { aiProviderStatus } from "../lib/ai/providers.js";
import { AI_INPUT_MAX_CHARS } from "../lib/ai/types.js";
import { optionalAuth, type AuthedRequest } from "../middleware/auth.js";
import { isMembershipActive } from "../lib/users.js";

// Underground helper endpoints. Free users and visitors may use the free providers.
// Grok is included only for active members and admin/owner accounts.
export const aiRouter = Router();

const assistSchema = z.object({
  mode: z.enum(["chat", "draft"]).default("chat"),
  prompt: z.string().trim().min(1, "Enter a question or draft prompt").max(AI_INPUT_MAX_CHARS, "Keep assistant prompts to 1,000 characters"),
  draftKind: z.enum(["job", "service"]).optional(),
  provider: z.enum(["cloudflare", "gemini", "groq", "openrouter", "grok"]).optional(),
});

function canUseGrok(req: AuthedRequest) {
  const user = req.user;
  if (!user) return false;
  return Boolean(user.isAdmin || isMembershipActive(user));
}

aiRouter.get(
  "/status",
  optionalAuth,
  asyncHandler(async (req, res) => {
    res.json(aiProviderStatus({ allowGrok: canUseGrok(req as AuthedRequest) }));
  }),
);

aiRouter.post(
  "/assist",
  aiRateLimit,
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = assistSchema.parse(req.body);
    if (body.prompt.length > AI_INPUT_MAX_CHARS) {
      throw new HttpError(400, "Keep assistant prompts to 1,000 characters");
    }
    const user = (req as AuthedRequest).user;
    const result = await runAssist({
      mode: body.mode,
      prompt: body.prompt,
      draftKind: body.draftKind,
      allowGrok: canUseGrok(req as AuthedRequest),
      forceProvider: user?.isAdmin ? body.provider : undefined,
    });
    res.json(result);
  }),
);
