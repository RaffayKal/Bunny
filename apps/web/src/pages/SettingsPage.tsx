import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function SettingsPage() {
  const { user, loading, setUser } = useAuth();
  const [offerServices, setOfferServices] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [availability, setAvailability] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    setOfferServices(Boolean(user.offerServices));
    setNotifyEmail(user.notifyEmail !== false);
    setNotifyInApp(user.notifyInApp !== false);
    setAvailability(user.availability || "");
  }, [user]);

  if (loading) {
    return (
      <div className="card">
        <h1>Account Settings</h1>
        <p>Loading settings…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Account Settings</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function save() {
    setError("");
    setSaved("");
    try {
      const data = await api<{ user: SessionUser }>("/api/users/me/settings", {
        method: "PATCH",
        body: JSON.stringify({ offerServices, notifyEmail, notifyInApp, availability }),
      });
      setUser(data.user);
      setSaved(offerServices ? "Settings saved. Offer Services is on, so you can accept jobs." : "Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    }
  }

  return (
    <div className="stack">
      <div className="card">
        <h1>Account Settings</h1>
        <p className="muted">Manage how you offer help, get notified, and keep your Bunny account up to date.</p>
        {saved && <div className="notice">{saved}</div>}
        {error && <div className="error">{error}</div>}
      </div>

      <div className="card">
        <h2>Offer Services</h2>
        <p className="muted">Turn this on to accept jobs, send offers, and appear as a helper. You can add rates on your profile.</p>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={offerServices}
            onChange={(e) => setOfferServices(e.target.checked)}
          />
          <span>{offerServices ? "Offering services" : "Not offering services"}</span>
        </label>
        <label className="field">Availability
          <input value={availability} onChange={(e) => setAvailability(e.target.value)} placeholder="Weekends and evenings" />
        </label>
        <div className="row">
          <Link className="btn secondary" to="/profile">Edit profile and rates</Link>
          <Link className="btn secondary" to="/custom-requests?mode=offer">Post help offered</Link>
        </div>
      </div>

      <div className="card">
        <h2>Notifications</h2>
        <label className="toggle-row">
          <input type="checkbox" checked={notifyInApp} onChange={(e) => setNotifyInApp(e.target.checked)} />
          <span>In-app notifications</span>
        </label>
        <label className="toggle-row">
          <input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} />
          <span>Email notifications</span>
        </label>
      </div>

      <div className="card">
        <h2>Account</h2>
        <div className="row">
          <Link className="btn secondary" to="/profile">Profile</Link>
          <Link className="btn secondary" to="/membership">Membership</Link>
          <Link className="btn secondary" to="/wallet">Wallet</Link>
          <Link className="btn secondary" to="/my-jobs">My bookings</Link>
        </div>
      </div>

      <button className="btn" type="button" onClick={() => void save()}>Save settings</button>
    </div>
  );
}
