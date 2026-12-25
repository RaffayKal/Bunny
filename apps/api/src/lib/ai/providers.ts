// Underground project: stealth multi-provider helper. Do not surface this in marketing copy.
import { env } from "../../env.js";
import { bunnyRuntime } from "../../runtime.js";
import { AI_PROVIDER_TIMEOUT_MS, type AiMessage, type AiProviderId } from "./types.js";

export class AiProviderError extends Error {
  status: number;
  retryable: boolean;

  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
    this.retryable = status === 408 || status === 429 || status >= 500;
  }
}

type FetchLike = typeof fetch;

let fetchImpl: FetchLike = fetch;

export function setAiFetchForTests(next?: FetchLike) {
  fetchImpl = next || fetch;
}

function timeoutSignal() {
  return AbortSignal.timeout(AI_PROVIDER_TIMEOUT_MS);
}

async function readErrorStatus(response: Response) {
  return response.status || 500;
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
        return (part as { text: string }).text;
      }
      return "";
    })
    .join("");
}

function extractText(payload: unknown, depth = 0): string {
  if (typeof payload === "string") return payload;
  if (!payload || typeof payload !== "object" || depth > 3) return "";
  const data = payload as Record<string, unknown>;
  if (typeof data.response === "string") return data.response;
  if (typeof data.output_text === "string") return data.output_text;
  if (typeof data.result === "string") return data.result;
  if (data.response && typeof data.response === "object") {
    const nested = extractText(data.response, depth + 1);
    if (nested) return nested;
  }
  if (data.result && typeof data.result === "object") {
    const nested = extractText(data.result, depth + 1);
    if (nested) return nested;
  }
  const choices = data.choices;
  if (Array.isArray(choices) && choices[0] && typeof choices[0] === "object") {
    const choice = choices[0] as { message?: { content?: unknown }; text?: unknown };
    const fromMessage = contentToText(choice.message?.content);
    if (fromMessage) return fromMessage;
    if (typeof choice.text === "string") return choice.text;
  }
  const candidates = data.candidates;
  if (Array.isArray(candidates) && candidates[0] && typeof candidates[0] === "object") {
    const content = (candidates[0] as { content?: { parts?: Array<{ text?: string }> } }).content;
    const text = content?.parts?.map((part) => part.text || "").join("") || "";
    if (text) return text;
  }
  return "";
}

function cloudflareErrorStatus(error: unknown) {
  if (error instanceof AiProviderError) return error.status;
  if (error && typeof error === "object" && "status" in error && typeof (error as { status: unknown }).status === "number") {
    return (error as { status: number }).status;
  }
  return 502;
}

// Current active Workers AI text models. llama-3.1-8b-instruct and llama-3.2-3b-instruct return HTTP 410.
export const CLOUDFLARE_AI_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/google/gemma-4-26b-a4b-it",
] as const;

async function runCloudflareModel(model: string, messages: AiMessage[]) {
  const ai = bunnyRuntime.ai;
  if (!ai) throw new AiProviderError("Cloudflare AI is not bound", 503);
  const prompt = messages.map((message) => `${message.role}: ${message.content}`).join("\n\n");
  const attempts: Array<Record<string, unknown>> = [
    { messages, max_tokens: 800, temperature: 0.4 },
    { prompt, max_tokens: 800, temperature: 0.4 },
  ];
  let lastError: unknown;
  for (const input of attempts) {
    try {
      const result = await Promise.race([
        ai.run(model, input),
        new Promise((_, reject) => {
          setTimeout(() => reject(new AiProviderError("Cloudflare AI timed out", 408)), AI_PROVIDER_TIMEOUT_MS);
        }),
      ]);
      const text = extractText(result);
      if (text.trim()) return text;
      lastError = new AiProviderError("Cloudflare AI returned an empty reply", 502);
    } catch (error) {
      lastError = error;
      if (cloudflareErrorStatus(error) === 410) break;
    }
  }
  if (lastError instanceof AiProviderError) throw lastError;
  throw new AiProviderError("Cloudflare AI failed", cloudflareErrorStatus(lastError));
}

async function runCloudflare(messages: AiMessage[]) {
  const ai = bunnyRuntime.ai;
  if (!ai) throw new AiProviderError("Cloudflare AI is not bound", 503);
  let lastError: unknown;
  for (const model of CLOUDFLARE_AI_MODELS) {
    try {
      return await runCloudflareModel(model, messages);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof AiProviderError) throw lastError;
  throw new AiProviderError("Cloudflare AI failed", cloudflareErrorStatus(lastError));
}

async function runGemini(messages: AiMessage[]) {
  const key = env.geminiApiKey;
  if (!key) throw new AiProviderError("Gemini is not configured", 503);
  const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
  const system = messages.find((message) => message.role === "system")?.content || "";
  const user = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n");
  let lastStatus = 502;
  for (const model of models) {
    const response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 800 },
        }),
        signal: timeoutSignal(),
      },
    );
    if (!response.ok) {
      lastStatus = await readErrorStatus(response);
      continue;
    }
    const text = extractText(await response.json());
    if (text.trim()) return text;
  }
  throw new AiProviderError("Gemini failed", lastStatus);
}

async function runGroq(messages: AiMessage[]) {
  const key = env.groqApiKey;
  if (!key) throw new AiProviderError("Groq is not configured", 503);
  return runOpenAiCompatibleWithMessages({
    url: "https://api.groq.com/openai/v1/chat/completions",
    key,
    models: ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
    messages,
  });
}

async function runOpenRouter(messages: AiMessage[]) {
  const key = env.openRouterApiKey;
  if (!key) throw new AiProviderError("OpenRouter is not configured", 503);
  return runOpenAiCompatibleWithMessages({
    url: "https://openrouter.ai/api/v1/chat/completions",
    key,
    models: ["z-ai/glm-5.3:free", "google/gemma-4-31b-it:free"],
    messages,
    extraHeaders: {
      "HTTP-Referer": "https://playbunny.app",
      "X-Title": "Bunny",
    },
  });
}

async function runGrok(messages: AiMessage[]) {
  const key = env.xaiApiKey;
  if (!key) throw new AiProviderError("Grok is not configured", 503);
  return runOpenAiCompatibleWithMessages({
    url: "https://api.x.ai/v1/chat/completions",
    key,
    models: ["grok-4.3", "grok-4.7"],
    messages,
  });
}

async function runOpenAiCompatibleWithMessages(opts: {
  url: string;
  key: string;
  models: string[];
  messages: AiMessage[];
  extraHeaders?: Record<string, string>;
}) {
  let lastStatus = 502;
  for (const model of opts.models) {
    const response = await fetchImpl(opts.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.key}`,
        ...(opts.extraHeaders || {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 800,
        messages: opts.messages,
      }),
      signal: timeoutSignal(),
    });
    if (!response.ok) {
      lastStatus = await readErrorStatus(response);
      continue;
    }
    const text = extractText(await response.json());
    if (text.trim()) return text;
  }
  throw new AiProviderError("Provider failed", lastStatus);
}

export function aiProviderStatus(opts?: { allowGrok?: boolean }) {
  return {
    cloudflare: Boolean(bunnyRuntime.ai),
    gemini: Boolean(env.geminiApiKey),
    groq: Boolean(env.groqApiKey),
    openrouter: Boolean(env.openRouterApiKey),
    grok: Boolean(opts?.allowGrok && env.xaiApiKey),
    smartHelper: true,
  };
}

export const AI_PROVIDER_ORDER: Array<{
  id: Exclude<AiProviderId, "smart">;
  available: () => boolean;
  complete: (messages: AiMessage[]) => Promise<string>;
}> = [
  { id: "cloudflare", available: () => Boolean(bunnyRuntime.ai), complete: runCloudflare },
  { id: "gemini", available: () => Boolean(env.geminiApiKey), complete: runGemini },
  { id: "groq", available: () => Boolean(env.groqApiKey), complete: runGroq },
  { id: "openrouter", available: () => Boolean(env.openRouterApiKey), complete: runOpenRouter },
  { id: "grok", available: () => Boolean(env.xaiApiKey), complete: runGrok },
];
