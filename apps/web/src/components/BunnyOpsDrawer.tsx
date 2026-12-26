import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

type OpsCategory = "support" | "hr" | "management" | "dispute" | "safety" | "billing" | "partnership";

type ThreadTurn = {
  role: "user" | "assistant";
  text: string;
  at: string;
};

type AssistReply = {
  reply: string;
  escalated: boolean;
  ticketId?: string;
  category: string;
  priority: string;
};

const TOPICS: Array<{ label: string; category: OpsCategory; prompt: string }> = [
  { label: "General Support", category: "support", prompt: "I need help using Bunny." },
  { label: "Verification & Account", category: "support", prompt: "How do I verify my Bunny account?" },
  { label: "Billing & Disputes", category: "billing", prompt: "I have a billing or payment question." },
  { label: "Safety Report", category: "safety", prompt: "I need to file a safety report." },
  { label: "HR & Partnerships", category: "hr", prompt: "I have an HR or partnership inquiry." },
];

export function BunnyOpsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const [topic, setTopic] = useState(TOPICS[0]!.label);
  const [category, setCategory] = useState<OpsCategory>("support");
  const [message, setMessage] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [thread, setThread] = useState<ThreadTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ticketId, setTicketId] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const remaining = useMemo(() => 1000 - message.length, [message.length]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [thread, ticketId]);

  async function send(nextMessage: string, requestOwner = false, nextCategory = category) {
    const trimmed = nextMessage.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<AssistReply>("/api/ops/assist", {
        method: "POST",
        body: JSON.stringify({
          message: trimmed.slice(0, 1000),
          category: nextCategory,
          history: thread.map((turn) => ({ role: turn.role, text: turn.text, at: turn.at })),
          contactEmail: user ? undefined : contactEmail.trim() || undefined,
          contactName: user ? undefined : contactName.trim() || undefined,
          requestOwner,
        }),
      });
      const now = new Date().toISOString();
      setThread((current) => [
        ...current,
        { role: "user", text: trimmed, at: now },
        { role: "assistant", text: data.reply, at: new Date().toISOString() },
      ]);
      setMessage("");
      if (data.escalated && data.ticketId) setTicketId(data.ticketId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bunny Desk could not answer right now.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await send(message);
  }

  if (!open) return null;

  return (
    <div className="ops-overlay" role="dialog" aria-modal="true" aria-label="Bunny Support and Operations 24/7">
      <button className="ops-backdrop" type="button" aria-label="Close Bunny Desk" onClick={onClose} />
      <aside className="ops-drawer">
        <div className="ops-drawer-header spread">
          <div>
            <p className="ops-kicker">Bunny Desk</p>
            <h2>Bunny Support & Operations · 24/7</h2>
          </div>
          <button className="btn secondary" type="button" onClick={onClose}>Close</button>
        </div>
        <div className="ops-drawer-body">
          <p className="muted">Ask about support, verification, membership, Marketplace, Dating safety, hiring, or partnerships. Routine questions are answered here. Owner review is available any time.</p>
          <div className="ops-pills">
            {TOPICS.map((item) => (
              <button
                key={item.label}
                className={`ops-pill${topic === item.label ? " active" : ""}`}
                type="button"
                onClick={() => {
                  setTopic(item.label);
                  setCategory(item.category);
                  setMessage(item.prompt);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          {!user ? (
            <div className="ops-contact">
              <label className="field">
                Name (optional)
                <input value={contactName} onChange={(event) => setContactName(event.target.value)} placeholder="Your name" />
              </label>
              <label className="field">
                Email (optional)
                <input type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} placeholder="So the owner can reply" />
              </label>
            </div>
          ) : null}
          <div className="ops-thread" aria-live="polite">
            {thread.length === 0 ? (
              <p className="muted">Bunny Desk is open 24/7. Choose a topic or write your question.</p>
            ) : (
              thread.map((turn, index) => (
                <div key={`${turn.at}-${index}`} className={`ops-bubble ${turn.role}`}>
                  <strong>{turn.role === "assistant" ? "Bunny Desk" : "You"}</strong>
                  <p>{turn.text}</p>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>
          {ticketId ? (
            <div className="notice ops-ticket">
              Escalated to the Bunny owner — Ticket #{ticketId}. The owner has been notified and will review this from the Command Center.
            </div>
          ) : null}
          {error ? <div className="error">{error}</div> : null}
        </div>
        <form className="ops-composer stack" onSubmit={(event) => void onSubmit(event)}>
          <label className="field">
            Message Bunny Desk
            <textarea
              maxLength={1000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask a question or describe what you need reviewed"
            />
          </label>
          <p className="muted">{remaining} characters left</p>
          <div className="row">
            <button className="btn" type="submit" disabled={busy || !message.trim()}>
              {busy ? "Sending…" : "Send"}
            </button>
            <button
              className="btn secondary"
              type="button"
              disabled={busy || (!message.trim() && thread.length === 0)}
              onClick={() => void send(message.trim() || thread.filter((turn) => turn.role === "user").at(-1)?.text || "Please escalate this to the owner.", true)}
            >
              Escalate to owner
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
