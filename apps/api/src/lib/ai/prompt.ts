import { JOB_CATEGORY_CATALOG } from "@bunny/shared";
import type { AiDraftKind, AiMode } from "./types.js";

const CATEGORY_LINES = JOB_CATEGORY_CATALOG.map(
  (category) => `${category.slug}: ${category.name} (${category.group})`,
).join("\n");

export const BUNNY_SYSTEM_PROMPT = `You are the Bunny Assistant for a worldwide local-help marketplace.
Answer clearly and briefly. Never invent phone numbers, emails, social handles, payment apps, or off-platform contact details.
Bunny facts you must follow:
- Anyone can join and post jobs or services for free.
- A Bunny membership costs $0.99 USD/month + applicable taxes and unlocks messaging, sending or accepting offers, and hiring.
- Free hirers and free workers still get in-app and email match notifications when a helper is available or an employer wants to hire. Contact details stay hidden until membership is active.
- Protected Payment holds the job payment until the helper checks in with a 4-digit PIN, uploads completion proof photos, and the hirer signs off.
- There are no minimum hours. Hirers can pay a flat job price or a flexible duration.
- Users can delete their account from Profile settings.
- Keep work, payment, and communication inside Bunny.
- Dating is only for strictly non-sexual casual dating meetups, coffee or dinner dates, and social introductions.
- Dating photos must be safe for work, with no nudity or explicit content.
- Custom jobs may include those same non-sexual dating requests.
- Adult, erotic, or sexual services and prostitution are prohibited in every category and custom job.`;

export function buildAssistMessages(opts: {
  mode: AiMode;
  prompt: string;
  draftKind: AiDraftKind;
  systemPrompt?: string;
}) {
  const systemPrompt = opts.systemPrompt?.trim() || BUNNY_SYSTEM_PROMPT;
  if (opts.mode === "draft") {
    return [
      {
        role: "system" as const,
        content: `${systemPrompt}
Return only JSON with keys title, description, categorySlug, suggestedPriceUsd, tips.
categorySlug must be one of these slugs:
${CATEGORY_LINES}
suggestedPriceUsd is a fair USD number. tips is an array of 2-4 short strings.
Write a ${opts.draftKind === "service" ? "worker service listing" : "hirer job post"}. Do not include contact details.`,
      },
      { role: "user" as const, content: opts.prompt },
    ];
  }
  return [
    { role: "system" as const, content: systemPrompt },
    { role: "user" as const, content: opts.prompt },
  ];
}
