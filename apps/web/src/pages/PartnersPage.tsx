import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function PartnersPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    company: "",
    kind: "advertising",
    message: "",
  });
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/partners/inquiries", { method: "POST", body: JSON.stringify(form) });
      setSaved("Thanks. Bunny will follow up about advertising or a partnership.");
      setForm((current) => ({ ...current, message: "" }));
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that inquiry");
    }
  }

  return (
    <div className="stack partners-page">
      <section className="hero">
        <div>
          <p className="badge gold">Advertise with Bunny</p>
          <h1>Partners & advertising</h1>
          <p className="hero-subhead">Bunny — Need someone?</p>
          <p>
            Bunny at <a href="https://playbunny.app">https://playbunny.app</a> is open for advertising and brand or local partnerships.
            Reach people looking for local help, Dating, and Marketplace listings. Job, lead, listing, and seller fees stay $0.
          </p>
        </div>
        <div className="hero-card">
          <h3>What partners can do</h3>
          <p>Sponsor a local campaign, feature a neighborhood business, or talk with us about a brand partnership.</p>
          <p>Membership stays a flat $0.99 USD/month + applicable taxes. There are no minimum hours.</p>
        </div>
      </section>

      <form className="card" onSubmit={(e) => void onSubmit(e)}>
        <h2>Partnership inquiry</h2>
        {error ? <div className="error">{error}</div> : null}
        <label className="field">Name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field">Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="field">Company<input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label>
        <label className="field">Interest
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="advertising">Advertising</option>
            <option value="brand">Brand partnership</option>
            <option value="local">Local partnership</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="field">Message<textarea required minLength={12} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></label>
        {saved ? <div className="notice">{saved}</div> : null}
        <button className="btn" type="submit">Send inquiry</button>
      </form>
    </div>
  );
}
