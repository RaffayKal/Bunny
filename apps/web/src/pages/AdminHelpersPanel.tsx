import { useEffect, useState } from "react";
import { api } from "../lib/api";

const HELPERS = [
  { id: "chief", label: "Chief of Staff" },
  { id: "ops", label: "Ops & Escalations" },
  { id: "moderation", label: "Moderation & Safety" },
  { id: "members", label: "Members & Payments" },
  { id: "broadcast", label: "Broadcast & Growth" },
] as const;

const CHIPS = [
  "Show overview metrics",
  "Recent signups",
  "List open escalations",
  "List open disputes",
  "Read kill switches",
  "Recent audit log",
];

type HelperId = (typeof HELPERS)[number]["id"];

type AssistantResponse = {
  helperLabel: string;
  reply: string;
  kind: "read" | "write_plan" | "chat";
  results?: unknown;
  plan?: { action: string; summary: string; params: Record<string, unknown>; requiresApproval: true };
};

export function AdminHelpersPanel({
  compact = false,
  onClose,
  initialMessage = "",
}: {
  compact?: boolean;
  onClose?: () => void;
  initialMessage?: string;
}) {
  const [helper, setHelper] = useState<HelperId>("chief");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [thread, setThread] = useState<AssistantResponse[]>([]);

  useEffect(() => {
    if (initialMessage.trim()) void ask(initialMessage);
    // Run once when a quick command opens the console.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMessage]);

  async function ask(nextMessage = message) {
    const text = nextMessage.trim();
    if (!text) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<AssistantResponse>("/api/admin/assistant", {
        method: "POST",
        body: JSON.stringify({ helper, message: text }),
      });
      setThread((current) => [...current, data]);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach Owner AI Helpers");
    } finally {
      setBusy(false);
    }
  }

  async function approve(plan: NonNullable<AssistantResponse["plan"]>) {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ result: unknown }>("/api/admin/assistant/execute", {
        method: "POST",
        body: JSON.stringify({ action: plan.action, params: plan.params }),
      });
      setThread((current) => [
        ...current,
        {
          helperLabel: "Owner action",
          reply: `Approved and ran: ${plan.summary}`,
          kind: "read",
          results: data.result,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run that owner action");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`card owner-ai-console${compact ? " compact" : ""}`} id="helpers">
      <div className="spread">
        <div>
          <p className="royal-kicker">Owner only</p>
          <h2>AI Helpers</h2>
        </div>
        {onClose ? <button className="btn secondary" type="button" onClick={onClose}>Close</button> : null}
      </div>
      <p className="muted">Talk in plain English. Reads run immediately. Writes wait for Approve & Run and always write an audit log.</p>
      <div className="owner-helper-pills">
        {HELPERS.map((item) => (
          <button key={item.id} type="button" className={helper === item.id ? "active" : ""} onClick={() => setHelper(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="owner-command-chips">
        {CHIPS.map((chip) => (
          <button key={chip} type="button" onClick={() => void ask(chip)}>{chip}</button>
        ))}
      </div>
      <div className="owner-ai-thread">
        {thread.length === 0 ? <p className="muted">Ask for metrics, a member lookup, or a live platform change.</p> : null}
        {thread.map((item, index) => (
          <div key={`${item.reply}-${index}`} className="owner-ai-turn">
            <strong>{item.helperLabel}</strong>
            <p>{item.reply}</p>
            {item.results ? <pre>{JSON.stringify(item.results, null, 2)}</pre> : null}
            {item.plan ? (
              <div className="owner-action-plan">
                <p><strong>Action Plan</strong> · {item.plan.summary}</p>
                <button className="btn" type="button" disabled={busy} onClick={() => void approve(item.plan!)}>Approve & Run</button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <form
        className="owner-ai-compose"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ask the owner helper to inspect or change Bunny"
          aria-label="Owner AI Helpers prompt"
        />
        <button className="btn" type="submit" disabled={busy}>{busy ? "Working…" : "Ask"}</button>
      </form>
    </div>
  );
}
