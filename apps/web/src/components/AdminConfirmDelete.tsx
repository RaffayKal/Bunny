import { useEffect, useRef, useState } from "react";

export function AdminConfirmDelete({
  title,
  warning,
  confirmLabel = "Permanently delete",
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  warning: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  return (
    <form
      ref={formRef}
      className="card danger-zone"
      style={{ marginTop: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        if (confirmation !== "DELETE") {
          setError("Type DELETE to confirm permanent deletion");
          return;
        }
        try {
          await onConfirm();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not delete this item");
        }
      }}
    >
      <h3>{title}</h3>
      <p>{warning} This cannot be undone.</p>
      {error && <div className="error">{error}</div>}
      <label className="field">
        Type DELETE to confirm
        <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" required />
      </label>
      <div className="row">
        <button className="btn danger" type="submit" disabled={busy}>
          {busy ? "Deleting…" : confirmLabel}
        </button>
        <button className="btn secondary" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
