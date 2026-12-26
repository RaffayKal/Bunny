// Underground project failover: Cloudflare -> Gemini -> Groq -> OpenRouter -> Grok -> Smart Helper.
import { categoryBySlug } from "@bunny/shared";
import { buildAssistMessages } from "./prompt.js";
import { AI_PROVIDER_ORDER, AiProviderError } from "./providers.js";
import { sanitizeAiDraft, sanitizeAiText } from "./sanitize.js";
import { smartChat, smartDraft } from "./smartFallback.js";
import {
  AI_PROVIDER_LABELS,
  type AiAssistResult,
  type AiDraft,
  type AiDraftKind,
  type AiMode,
  type AiProviderId,
} from "./types.js";

function inferDraftKind(prompt: string, draftKind?: AiDraftKind): AiDraftKind {
  if (draftKind) return draftKind;
  return /service|listing|i can help|my rate/i.test(prompt) ? "service" : "job";
}

function parseDraft(raw: string, prompt: string, draftKind: AiDraftKind): AiDraft {
  const fallback = smartDraft(prompt, draftKind);
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return fallback;
  try {
    const parsed = JSON.parse(match[0]) as Partial<AiDraft>;
    const categorySlug = categoryBySlug(String(parsed.categorySlug || ""))?.slug || fallback.categorySlug;
    const price = Number(parsed.suggestedPriceUsd);
    return {
      title: String(parsed.title || fallback.title).trim() || fallback.title,
      description: String(parsed.description || fallback.description).trim() || fallback.description,
      categorySlug,
      suggestedPriceUsd: Number.isFinite(price) && price > 0 ? Math.round(price) : fallback.suggestedPriceUsd,
      tips: Array.isArray(parsed.tips) ? parsed.tips.map((tip) => String(tip)) : fallback.tips,
    };
  } catch {
    return fallback;
  }
}

function shouldFailover(error: unknown) {
  if (error instanceof AiProviderError) return error.retryable || error.status === 404 || error.status === 401 || error.status === 403;
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) return true;
  return true;
}

export async function runAssist(opts: {
  mode: AiMode;
  prompt: string;
  draftKind?: AiDraftKind;
  allowGrok?: boolean;
  forceProvider?: Exclude<AiProviderId, "smart">;
  systemPrompt?: string;
  fallbackReply?: string;
}): Promise<AiAssistResult> {
  const draftKind = inferDraftKind(opts.prompt, opts.draftKind);
  const messages = buildAssistMessages({
    mode: opts.mode,
    prompt: opts.prompt,
    draftKind,
    systemPrompt: opts.systemPrompt,
  });
  const providers = opts.forceProvider
    ? AI_PROVIDER_ORDER.filter((provider) => provider.id === opts.forceProvider)
    : AI_PROVIDER_ORDER;

  for (const provider of providers) {
    if (provider.id === "grok" && !opts.allowGrok) continue;
    if (!provider.available()) continue;
    try {
      const raw = await provider.complete(messages);
      if (opts.mode === "draft") {
        const draft = sanitizeAiDraft(parseDraft(raw, opts.prompt, draftKind));
        return {
          mode: "draft",
          provider: provider.id,
          providerLabel: AI_PROVIDER_LABELS[provider.id],
          reply: sanitizeAiText(`Draft ready: ${draft.title}`),
          draft,
        };
      }
      return {
        mode: "chat",
        provider: provider.id,
        providerLabel: AI_PROVIDER_LABELS[provider.id],
        reply: sanitizeAiText(raw),
      };
    } catch (error) {
      if (!shouldFailover(error)) continue;
    }
  }

  if (opts.mode === "draft") {
    const draft = sanitizeAiDraft(smartDraft(opts.prompt, draftKind));
    return {
      mode: "draft",
      provider: "smart",
      providerLabel: AI_PROVIDER_LABELS.smart,
      reply: sanitizeAiText(`Draft ready: ${draft.title}`),
      draft,
    };
  }

  return {
    mode: "chat",
    provider: "smart",
    providerLabel: AI_PROVIDER_LABELS.smart,
    reply: sanitizeAiText(opts.fallbackReply || smartChat(opts.prompt)),
  };
}
