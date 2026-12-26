import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function DeleteAccountCard() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete() {
    setError("");
    setDeleting(true);
    try {
      await api("/api/auth/account", {
        method: "DELETE",
        body: JSON.stringify({ confirmed: true }),
      });
      logout();
      navigate("/login?deleted=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete account");
      setDeleting(false);
    }
  }

  return (
    <div className="card danger-zone">
      <h2>Delete account</h2>
      <p>Deleting your account cancels any active membership, permanently removes your account and listings, and signs you out. You cannot delete an account while a payment or payout is still pending to send or receive, including job Protected Payments, Marketplace Protected Payments, held seller payouts, or open payment disputes.</p>
      {error && !open ? <div className="error">{error}</div> : null}
      <button
        className="btn danger"
        type="button"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        Delete account
      </button>
      {open ? (
        <div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-account-title">
          <div className="confirm-sheet card">
            <h2 id="delete-account-title">Delete account</h2>
            <p>Are you sure you want to permanently delete your Bunny account? This cannot be undone.</p>
            {error ? <div className="error">{error}</div> : null}
            <div className="row">
              <button className="btn secondary" type="button" disabled={deleting} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="btn danger" type="button" disabled={deleting} onClick={() => void confirmDelete()}>
                {deleting ? "Deleting…" : "Delete account"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
