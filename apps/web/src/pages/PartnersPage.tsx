import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

export function PartnersPage() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    company: "",
    inquiryType: "advertising",
    message: "",
  });
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaved("");
    setBusy(true);
    try {
      await api("/api/partners/inquiries", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setSaved("Thanks. Bunny received your partnership inquiry.");
      setForm({ name: "", email: "", company: "", inquiryType: "advertising", message: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that inquiry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="hero partners-hero">
        <div>
          <p className="badge gold">Advertising and partnerships</p>
          <h1>Partner with Bunny</h1>
          <p className="hero-subhead">Bunny — Need someone?</p>
          <p>
            Bunny at <a href="https://playbunny.app">https://playbunny.app</a> is open for advertising,
            brand campaigns, and local partnerships. Reach people looking for nearby help, Dating, and Marketplace listings.
          </p>
        </div>
        <div className="hero-card">
          <h3>What partners get</h3>
          <p>$0 job fees, $0 lead fees, and $0 listing fees keep the marketplace active.</p>
          <p>Jobs & Dating plus a dedicated Marketplace tab give brands more than one place to show up.</p>
          <p>Membership is a flat $0.99 USD/month + applicable taxes.</p>
        </div>
      </section>

      <form className="card" onSubmit={(e) => void onSubmit(e)}>
        <h2>Advertising and partnership inquiry</h2>
        <p className="muted">Tell us about your brand, city, or campaign. We will follow up by email.</p>
        {saved && <div className="notice">{saved}</div>}
        {error && <div className="error">{error}</div>}
        <label className="field">Name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field">Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="field">Company<input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label>
        <label className="field">Inquiry type
          <select value={form.inquiryType} onChange={(e) => setForm({ ...form, inquiryType: e.target.value })}>
            <option value="advertising">Advertising</option>
            <option value="brand">Brand partnership</option>
            <option value="local">Local partnership</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="field">Message<textarea required minLength={12} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></label>
        <button className="btn" type="submit" disabled={busy}>{busy ? "Sending…" : "Send inquiry"}</button>
      </form>
      <p className="muted"><Link to="/">Back to Bunny</Link></p>
    </div>
  );
}
