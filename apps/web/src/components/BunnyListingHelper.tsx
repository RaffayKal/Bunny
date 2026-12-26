import { useState, type FormEvent, type MouseEvent } from "react";
import { api } from "../lib/api";

export type BunnyListingDraft = {
  title: string;
  description: string;
  categorySlug: string;
  suggestedPriceUsd: number;
  tips: string[];
};

type AssistReply = {
  reply: string;
  draft?: BunnyListingDraft;
};

export function BunnyListingHelper({
  kind,
  onApply,
}: {
  kind: "job" | "service" | "listing";
  onApply: (draft: BunnyListingDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);

  async function writeDraft(event: FormEvent | MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    setApplied(false);
    try {
      const data = await api<AssistReply>("/api/ai/assist", {
        method: "POST",
        body: JSON.stringify({
          mode: "draft",
          prompt: trimmed.slice(0, 1000),
          ...(kind === "listing" ? {} : { draftKind: kind }),
        }),
      });
      if (!data.draft?.title || !data.draft.description) {
        throw new Error("Bunny Helper could not draft that yet. Try a few more words.");
      }
      onApply(data.draft);
      setApplied(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bunny Helper could not write that right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="bunny-listing-helper"
      open={open}
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>Need help writing this? Describe it in a few words</summary>
      <div className="bunny-listing-helper-form">
        <p className="muted">Bunny Helper fills the title and description from a short note. You can edit everything after.</p>
        <label className="field">
          Short description
          <textarea
            maxLength={1000}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={
              kind === "service"
                ? "Weekend furniture assembly and TV mounting"
                : kind === "listing"
                  ? "Oak dining table, good condition, pickup"
                  : "Need help moving a sofa this Saturday"
            }
          />
        </label>
        {error ? <div className="error">{error}</div> : null}
        {applied ? <p className="notice">Bunny Helper filled the listing. Review the fields before posting.</p> : null}
        <button className="btn" type="button" disabled={busy || !prompt.trim()} onClick={(event) => void writeDraft(event)}>
          {busy ? "Writing…" : "Fill this listing"}
        </button>
      </div>
    </details>
  );
}
