import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CURRENCIES,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  CUSTOM_SERVICE_GROUPS,
  contactInfoError,
  currencyForCountry,
  prohibitedServicesError,
  categoryBySlug,
  type SessionUser,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { BunnyListingHelper } from "../components/BunnyListingHelper";

export function OfferHelpFormPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    rateType: "hourly" as "hourly" | "flat",
    rateAmount: 40,
    currency: user?.currency || "USD",
    categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    const blocked = contactInfoError(form.title, form.description) || prohibitedServicesError(form.title, form.description);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      await api<{ user: SessionUser }>("/api/custom-requests/help-offers", {
        method: "POST",
        body: JSON.stringify({ ...form, currency: form.currency || currencyForCountry(user.country) }),
      });
      navigate("/custom-requests?mode=offer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that help offer");
    }
  }

  return (
    <form className="card" onSubmit={(e) => void onSubmit(e)}>
      <p className="muted"><Link to="/custom-requests?mode=offer">Custom Requests</Link></p>
      <h1>Offer Help</h1>
      <p className="muted">List a skill or service you offer. Anyone who wants to hire you can browse and message you. Posting is free. $0 listing fees.</p>
      {error ? <div className="error">{error}</div> : null}
      <BunnyListingHelper
        kind="service"
        onApply={(draft) => {
          const category = categoryBySlug(draft.categorySlug);
          setForm((current) => ({
            ...current,
            title: draft.title,
            description: draft.description,
            categoryGroup: category?.group || current.categoryGroup,
            rateAmount: draft.suggestedPriceUsd || current.rateAmount,
          }));
        }}
      />
      <label className="field">Title<input required minLength={3} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label className="field">Description<textarea required minLength={10} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label className="field">Category group
        <select value={form.categoryGroup} onChange={(e) => setForm({ ...form, categoryGroup: e.target.value })}>
          {CUSTOM_SERVICE_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
        </select>
      </label>
      <label className="field">Rate type
        <select value={form.rateType} onChange={(e) => setForm({ ...form, rateType: e.target.value as "flat" | "hourly" })}>
          <option value="hourly">Hourly</option>
          <option value="flat">Flat</option>
        </select>
      </label>
      <label className="field">Rate<input type="number" min={1} step="0.01" required value={form.rateAmount} onChange={(e) => setForm({ ...form, rateAmount: Number(e.target.value) })} /></label>
      <label className="field">Currency
        <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
          {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
        </select>
      </label>
      <button className="btn" type="submit">Post help offer</button>
    </form>
  );
}
