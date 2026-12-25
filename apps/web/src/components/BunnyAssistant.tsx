import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { categoryBySlug } from "@bunny/shared";
import { api } from "../lib/api";
import { saveDraft } from "../lib/drafts";

type AssistantDraft = {
  title: string;
  description: string;
  categorySlug: string;
  suggestedPriceUsd: number;
  tips: string[];
};

type AssistantReply = {
  mode: "chat" | "draft";
  providerLabel: string;
  reply: string;
  draft?: AssistantDraft;
};

const CHIPS = [
  { label: "Draft a job post", prompt: "Draft a job post for help around the house", mode: "draft" as const, draftKind: "job" as const },
  { label: "Write my service listing", prompt: "Write a service listing for the help I can offer", mode: "draft" as const, draftKind: "service" as const },
  { label: "Estimate a fair price", prompt: "Estimate a fair price for a local moving or cleaning job", mode: "chat" as const },
  { label: "How Bunny works", prompt: "How Bunny works", mode: "chat" as const },
];

export function BunnyAssistant() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AssistantReply | null>(null);
  const [draftKind, setDraftKind] = useState<"job" | "service">("job");
  const [copied, setCopied] = useState(false);
  const remaining = useMemo(() => 1000 - prompt.length, [prompt.length]);

  async function ask(nextPrompt: string, mode: "chat" | "draft" = "chat", draftKind?: "job" | "service") {
    const trimmed = nextPrompt.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<AssistantReply>("/api/ai/assist", {
        method: "POST",
        body: JSON.stringify({ mode, prompt: trimmed.slice(0, 1000), draftKind }),
      });
      if (draftKind) setDraftKind(draftKind);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The assistant could not answer right now.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const nextKind = /service listing|i can help/i.test(prompt) ? "service" : "job";
    await ask(prompt, /draft|listing|write my/i.test(prompt) ? "draft" : "chat", nextKind);
  }

  async function copyDraft() {
    if (!result?.draft) return;
    const text = `${result.draft.title}\n\n${result.draft.description}\n\nSuggested price: $${result.draft.suggestedPriceUsd}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  function useDraft() {
    if (!result?.draft) return;
    const category = categoryBySlug(result.draft.categorySlug);
    if (draftKind === "service") {
      saveDraft("bunny_custom_service_draft", {
        title: result.draft.title,
        description: result.draft.description,
        rateAmount: result.draft.suggestedPriceUsd,
        categoryGroup: category?.group || "Custom / Anything Else",
      });
      setOpen(false);
      window.dispatchEvent(new Event("bunny-assistant-draft"));
      navigate("/profile");
      return;
    }
    saveDraft("bunny_custom_request_draft_new", {
      title: result.draft.title,
      description: result.draft.description,
      categoryGroup: category?.group || "Custom / Anything Else",
      country: "US",
      city: "",
      county: "",
      neighborhood: "",
      postalCode: "",
      preferredDate: "",
      preferredTime: "",
      budgetType: "flat",
      budgetAmount: result.draft.suggestedPriceUsd,
      currency: "USD",
      hours: "",
    });
    setOpen(false);
    window.dispatchEvent(new Event("bunny-assistant-draft"));
    navigate("/custom-requests/new");
  }

  return (
    <>
      <button className="assistant-fab" type="button" aria-label="Bunny Assistant" onClick={() => setOpen(true)}>
        <span className="assistant-fab-label">Bunny Assistant</span>
      </button>
      {open ? (
        <div className="assistant-overlay" role="dialog" aria-label="Bunny Assistant">
          <button className="assistant-backdrop" type="button" aria-label="Close assistant" onClick={() => setOpen(false)} />
          <aside className="assistant-drawer">
            <div className="spread">
              <h2>Bunny Assistant</h2>
              <button className="btn secondary" type="button" onClick={() => setOpen(false)}>Close</button>
            </div>
            <p className="muted">Ask a question or draft a post. Contact details stay off Bunny.</p>
            <div className="assistant-chips">
              {CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  className="btn secondary"
                  type="button"
                  onClick={() => {
                    setPrompt(chip.prompt);
                    void ask(chip.prompt, chip.mode, chip.draftKind);
                  }}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <form className="stack" onSubmit={(e) => void onSubmit(e)}>
              <label className="field">
                Ask Bunny
                <textarea
                  maxLength={1000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the job, listing, or question"
                />
              </label>
              <p className="muted">{remaining} characters left</p>
              <button className="btn" type="submit" disabled={busy || !prompt.trim()}>
                {busy ? "Thinking…" : "Ask"}
              </button>
            </form>
            {error ? <div className="error">{error}</div> : null}
            {result ? (
              <div className="card assistant-result">
                <div className="spread">
                  <strong>Answer</strong>
                  <span className="badge assistant-provider">{result.providerLabel}</span>
                </div>
                <p>{result.reply}</p>
                {result.draft ? (
                  <div className="assistant-draft">
                    <h3>{result.draft.title}</h3>
                    <p>{result.draft.description}</p>
                    <p className="muted">
                      {categoryBySlug(result.draft.categorySlug)?.name || result.draft.categorySlug} · ${result.draft.suggestedPriceUsd} USD
                    </p>
                    {result.draft.tips.map((tip) => (
                      <p key={tip} className="muted">{tip}</p>
                    ))}
                    <div className="row">
                      <button className="btn secondary" type="button" onClick={() => void copyDraft()}>{copied ? "Copied" : "Copy"}</button>
                      <button className="btn" type="button" onClick={useDraft}>Use in form</button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}
    </>
  );
}
