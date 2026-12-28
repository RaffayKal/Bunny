import { useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

const REASONS = [
  ["spam", "Spam"],
  ["scam", "Scam or fraud"],
  ["harassment", "Harassment"],
  ["hate", "Hate"],
  ["sexual_content", "Sexual content"],
  ["violence", "Violence or threats"],
  ["impersonation", "Impersonation"],
  ["prohibited", "Prohibited content"],
  ["safety", "Safety concern"],
  ["other", "Other"],
] as const;

export function ReportContentForm({
  targetType,
  targetId,
  label = "Report",
}: {
  targetType: "user" | "job" | "service" | "listing" | "message" | "review" | "dating_profile";
  targetId: string;
  label?: string;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number][0]>("safety");
  const [details, setDetails] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  if (!user || user.id === targetId) return null;

  return (
    <div className="stack">
      {!open ? (
        <button className="btn secondary" type="button" onClick={() => setOpen(true)}>
          {label}
        </button>
      ) : (
        <form
          className="card"
          onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            try {
              await api("/api/reports", {
                method: "POST",
                body: JSON.stringify({ targetType, targetId, reason, details }),
              });
              setNotice("Report sent to the owner for review.");
              setOpen(false);
              setDetails("");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not send this report");
            }
          }}
        >
          <h3>{label}</h3>
          <label className="field">
            Reason
            <select value={reason} onChange={(event) => setReason(event.target.value as typeof reason)}>
              {REASONS.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Details
            <textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={3} />
          </label>
          {error ? <div className="error">{error}</div> : null}
          <div className="row">
            <button className="btn danger" type="submit">
              Send report
            </button>
            <button className="btn secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {notice ? <div className="notice">{notice}</div> : null}
    </div>
  );
}
