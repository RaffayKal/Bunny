import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { SavedPaymentMethod, SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { DeleteAccountCard } from "../components/DeleteAccountCard";
import { LocationDiscoverControls } from "../components/LocationDiscoverControls";

export function SettingsPage() {
  const { user, loading, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const offerPrompt = params.get("offer") === "1";
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);
  const [form, setForm] = useState({
    name: "",
    city: "",
    bio: "",
    availability: "",
  });
  const [verificationStatus, setVerificationStatus] = useState<"none" | "pending" | "approved" | "rejected" | null>(null);
  const [verificationReason, setVerificationReason] = useState("");

  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || "",
      city: user.city || "",
      bio: user.bio || "",
      availability: user.availability || "",
    });
    void api<{ methods: SavedPaymentMethod[] }>("/api/payments/methods")
      .then((data) => setMethods(data.methods))
      .catch(() => setMethods([]));
    void api<{ status: "none" | "pending" | "approved" | "rejected"; rejectionReason: string | null }>("/api/verification/status")
      .then((data) => {
        setVerificationStatus(data.status);
        setVerificationReason(data.rejectionReason || "");
      })
      .catch(() => setVerificationStatus(null));
  }, [user]);

  if (loading) return <p>Loading settings…</p>;
  if (!user) {
    return (
      <div className="card">
        <h1>Account Settings</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const data = await api<{ user: SessionUser }>("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify(form),
      });
      setUser(data.user);
      setSaved("Account details saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    }
  }

  async function patchSettings(payload: Record<string, unknown>, message: string) {
    setError("");
    try {
      const data = await api<{ user: SessionUser }>("/api/users/me/settings", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      setSaved(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update settings");
    }
  }

  return (
    <div className="stack settings-page">
      <div className="spread">
        <div>
          <h1>Account Settings</h1>
          <p className="muted">Manage your profile, Offer Services, and notifications.</p>
        </div>
        <Link className="btn secondary" to="/profile">Open full profile</Link>
      </div>
      {offerPrompt ? (
        <div className="notice">Turn on Offer Services to accept jobs. The change saves immediately.</div>
      ) : null}
      {saved ? <div className="notice">{saved}</div> : null}
      {error ? <div className="error">{error}</div> : null}

      <section className="card">
        <h2>Location</h2>
        <p className="muted">Turn precise location on for closest-first sorting and distance filters. Click the same switch again to turn it off and clear your saved GPS.</p>
        <LocationDiscoverControls />
      </section>

      <section className="card">
        <h2>Offer Services</h2>
        <p className="muted">Turn this on to accept jobs and appear as a helper. Listing is free. Messaging and hiring use the $0.99 USD/month + applicable taxes membership.</p>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={user.offerServices}
            onChange={(e) => void patchSettings({ offerServices: e.target.checked }, e.target.checked ? "Offer Services is on. You can accept jobs." : "Offer Services is off.")}
          />
          <span>{user.offerServices ? "Offering services" : "Not offering services"}</span>
        </label>
        <label className="field">Availability
          <input
            value={form.availability}
            onChange={(e) => setForm({ ...form, availability: e.target.value })}
            onBlur={() => void patchSettings({ availability: form.availability }, "Availability saved")}
          />
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={user.availableToday}
            onChange={(e) => void patchSettings({ availableToday: e.target.checked }, "Availability updated")}
          />
          <span>Available today</span>
        </label>
      </section>

      <form className="card" onSubmit={(e) => void saveProfile(e)}>
        <h2>Profile</h2>
        <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field">City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
        <label className="field">Bio<textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></label>
        <button className="btn" type="submit">Save profile</button>
      </form>

      <section className="card">
        <h2>Notifications</h2>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={user.notifyInApp}
            onChange={(e) => void patchSettings({ notifyInApp: e.target.checked }, "In-app notification setting saved")}
          />
          <span>In-app notifications</span>
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={user.notifyEmail}
            onChange={(e) => void patchSettings({ notifyEmail: e.target.checked }, "Email notification setting saved")}
          />
          <span>Email notifications</span>
        </label>
        <p className="muted">Dismissed alerts stay gone after reload. Use Dismiss all in the notification center to clear the current list.</p>
      </section>

      <section className="card">
        <h2>Payment and payout methods</h2>
        <p className="muted">You can remove saved cards, bank accounts, and payout methods anytime. Membership is not required to delete them.</p>
        {methods.length === 0 ? <p className="muted">No saved payment methods.</p> : null}
        {methods.map((method) => (
          <div key={method.id} className="spread" style={{ marginBottom: 8 }}>
            <span>{method.bankName || method.brand} · •••• {method.last4}</span>
            <button
              className="btn secondary"
              type="button"
              onClick={async () => {
                setError("");
                try {
                  await api(`/api/payments/methods/${method.id}`, { method: "DELETE" });
                  setMethods((current) => current.filter((item) => item.id !== method.id));
                  setSaved("Payment method removed");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not remove that payment method");
                }
              }}
            >
              Remove
            </button>
          </div>
        ))}
        {(user.payoutAccountStatus !== "none" || user.payoutBankName || user.payoutBankNickname) ? (
          <div className="spread">
            <span>
              Payout method: {user.payoutBankName || user.payoutBankNickname || user.payoutAccountStatus}
              {user.payoutLast4 ? ` · •••• ${user.payoutLast4}` : ""}
            </span>
            <button
              className="btn danger"
              type="button"
              onClick={async () => {
                setError("");
                try {
                  const data = await api<{ user: SessionUser }>("/api/payments/payouts", { method: "DELETE" });
                  setUser(data.user);
                  setSaved("Payout method removed");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not remove that payout method");
                }
              }}
            >
              Delete payout method
            </button>
          </div>
        ) : (
          <p className="muted">No payout method linked.</p>
        )}
      </section>

      <section className="card">
        <h2>Identity verification</h2>
        {user.verifiedBadge || verificationStatus === "approved" ? (
          <p><span className="badge verified">Verified</span></p>
        ) : verificationStatus === "pending" ? (
          <p><span className="badge warn">Pending admin review</span></p>
        ) : verificationStatus === "rejected" ? (
          <p className="error">Verification was not approved.{verificationReason ? ` Reason: ${verificationReason}.` : ""} Submit a new photo from Profile.</p>
        ) : (
          <p className="muted">Submit a verification photo from Profile. An admin reviews it before a Verified badge appears.</p>
        )}
        <Link className="btn secondary" to="/profile#verification">
          {user.verifiedBadge ? "View verification" : verificationStatus === "rejected" ? "Submit a new verification photo" : verificationStatus === "pending" ? "View verification status" : "Submit verification photo"}
        </Link>
      </section>

      <section className="card">
        <h2>Account</h2>
        <p className="muted">Email {user.email} · {user.emailVerified ? "Verified" : "Not verified yet"}</p>
        <div className="row">
          <Link className="btn secondary" to="/membership">Membership</Link>
          <Link className="btn secondary" to="/wallet">Wallet</Link>
          <button
            className="btn secondary"
            type="button"
            onClick={() => {
              logout();
              navigate("/");
            }}
          >
            Sign out
          </button>
        </div>
      </section>

      <DeleteAccountCard />
    </div>
  );
}
