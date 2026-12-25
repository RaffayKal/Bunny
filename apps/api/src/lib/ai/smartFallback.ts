import { JOB_CATEGORY_CATALOG, categoryBySlug, searchCategories } from "@bunny/shared";
import type { AiDraft, AiDraftKind } from "./types.js";

const PRICE_BY_SLUG: Record<string, number> = {
  moving: 80,
  cleaning: 70,
  "deep-cleaning": 120,
  handyman: 60,
  furniture: 55,
  yard: 50,
  grocery: 35,
  "pet-care": 30,
  tech: 65,
  massage: 80,
  chiropractor: 90,
  companion: 45,
  dating: 40,
};

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "what", "fair", "price", "help", "need",
  "job", "post", "draft", "write", "listing", "local", "about", "from", "your", "please",
  "can", "you", "how", "much", "does", "cost", "estimate", "around", "house",
]);

function promptTokens(prompt: string) {
  return prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function tokenHits(haystack: string, token: string) {
  return haystack.split(/[^a-z0-9]+/).some((word) => word === token || word.startsWith(token) || (word.length >= 4 && token.startsWith(word)));
}

function pickCategory(prompt: string) {
  const matches = searchCategories(prompt);
  if (matches.length === 1) return matches[0]!;
  const lower = prompt.toLowerCase();
  const named = JOB_CATEGORY_CATALOG.find((category) => lower.includes(category.slug) || lower.includes(category.name.toLowerCase()));
  if (named) return named;

  const tokens = promptTokens(prompt);
  let best: (typeof JOB_CATEGORY_CATALOG)[number] | undefined;
  let bestScore = 0;
  for (const category of JOB_CATEGORY_CATALOG) {
    const haystack = `${category.slug} ${category.name} ${category.description} ${category.group}`.toLowerCase();
    const score = tokens.reduce((total, token) => total + (tokenHits(haystack, token) ? 1 : 0), 0);
    if (score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  if (best && bestScore > 0) return best;
  return JOB_CATEGORY_CATALOG.find((category) => category.slug === "handyman") || JOB_CATEGORY_CATALOG[0]!;
}

function taskFromPrompt(prompt: string) {
  return prompt
    .replace(/^(please\s+)?(draft|write|create)\s+(a\s+|my\s+)?(job post|service listing|listing)\s+(for\s+)?/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function suggestedPrice(slug: string) {
  return PRICE_BY_SLUG[slug] || 50;
}

export function smartDraft(prompt: string, draftKind: AiDraftKind): AiDraft {
  const task = taskFromPrompt(prompt);
  const category = pickCategory(task || prompt);
  const price = suggestedPrice(category.slug);
  const titleBase = (task || category.name).replace(/\s+/g, " ").trim().slice(0, 60);
  if (draftKind === "service") {
    return {
      title: `${category.name} help`,
      description: `I can help with ${category.name.toLowerCase()} jobs such as ${task || category.description} I work carefully, keep updates in Bunny, and finish the agreed job without a minimum-hour requirement.`,
      categorySlug: category.slug,
      suggestedPriceUsd: price,
      tips: [
        "List the tasks you can finish and any tools you bring.",
        "Keep phone numbers, emails, and payment apps out of the listing.",
        "A flat job price is fine; hours are optional.",
      ],
    };
  }
  return {
    title: titleBase.length >= 3 ? titleBase.replace(/^\w/, (letter) => letter.toUpperCase()) : `Need ${category.name.toLowerCase()} help`,
    description: `${task || category.description} Please complete the job as described. No minimum hours — pay for the job getting done.`,
    categorySlug: category.slug,
    suggestedPriceUsd: price,
    tips: [
      "Describe the result you want, not a long hourly shift.",
      "Keep contact details out of the post; Bunny notifies available helpers.",
      "Protected Payment holds funds until PIN check-in, proof photos, and your sign-off.",
    ],
  };
}

export function smartChat(prompt: string) {
  const lower = prompt.toLowerCase();
  if (/price|cost|estimate|fair|budget|rate/.test(lower) && !/how bunny works/.test(lower)) {
    const category = pickCategory(prompt);
    return `A fair starting price for ${category.name} is about $${suggestedPrice(category.slug)} USD as a flat job price. Adjust for stairs, supplies, travel, and how large the job is. There are no minimum hours — pay for the job getting done.`;
  }
  if (/how bunny works|membership|message|offer|hire|join|post/.test(lower)) {
    return [
      "You can join Bunny and post jobs or services for free.",
      "A Bunny membership ($0.99/mo + applicable tax) unlocks messaging, sending or accepting offers, and hiring.",
      "Free hirers and workers still get match notifications when a helper is available or an employer wants to hire. Contact details stay hidden until membership is active.",
      "Protected Payment holds the job payment until the helper checks in with a 4-digit PIN, uploads completion proof photos, and the hirer signs off.",
      "There are no minimum hours. You can delete your account from Profile settings.",
    ].join(" ");
  }
  if (/safe|pin|proof|payment|protect/.test(lower)) {
    return "Keep the job on Bunny. Protected Payment holds funds until the helper checks in with the 4-digit PIN, uploads completion proof photos, and you sign off. Do not share phone numbers, emails, or off-platform payment handles.";
  }
  const category = pickCategory(prompt);
  const known = categoryBySlug(category.slug);
  return `I can help you draft a job post or service listing, estimate a fair price, or explain how Bunny works. For “${prompt.trim().slice(0, 80)}”, ${known?.name || "a local helper"} is a good category to start with. Keep contact details inside Bunny.`;
}
