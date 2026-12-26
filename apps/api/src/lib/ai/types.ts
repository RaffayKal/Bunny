export type AiMode = "chat" | "draft";
export type AiDraftKind = "job" | "service";
export type AiProviderId = "cloudflare" | "gemini" | "groq" | "openrouter" | "grok" | "smart";

export type AiDraft = {
  title: string;
  description: string;
  categorySlug: string;
  suggestedPriceUsd: number;
  tips: string[];
};

export type AiAssistResult = {
  mode: AiMode;
  provider: AiProviderId;
  providerLabel: string;
  reply: string;
  draft?: AiDraft;
};

export type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  cloudflare: "Cloudflare AI",
  gemini: "Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
  grok: "Bunny Assistant",
  smart: "Smart Helper",
};

export const AI_INPUT_MAX_CHARS = 1000;
export const AI_PROVIDER_TIMEOUT_MS = 10_000;
