import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CURRENCIES,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  CUSTOM_SERVICE_GROUPS,
  NO_MINIMUM_HOURS_NOTE,
  categoryByName,
  contactInfoError,
  currencyForCountry,
  prohibitedServicesError,
  type CategorySummary,
  type HelpOfferDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { ProhibitedServicesWarning } from "../components/ProhibitedServicesWarning";

export function HelpOfferFormPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: CUSTOM_CATEGORY_NAME,
    categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
    country: user?.country || "US",
    city: user?.city || "",
    county: "",
    postalCode: user?.postalCode || "",
    rateType: "flat" as "flat" | "hourly",
    rateAmount: 40,
    currency: user?.currency || "USD",
  });

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(data.categories || []));
  }, []);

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
      const data = await api<{ offer: HelpOfferDto }>("/api/help-offers", {
        method: "POST",
        body: JSON.stringify({ ...form, rateAmount: Number(form.rateAmount) }),
      });
      navigate(`/help-offers/${data.offer.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that help offer");
    }
  }

  return (
    <form className="card" onSubmit={(e) => void onSubmit(e)}>
      <p className="muted"><Link to="/custom-requests?mode=offer">Offer Help</Link></p>
      <h1>Post help offered</h1>
      <p className="muted">List the help you can provide so people nearby can hire or message you. {NO_MINIMUM_HOURS_NOTE}.</p>
      {!user && <p className="notice">Sign in to post help offered. <Link to="/login">Sign in</Link></p>}
      {error && <div className="error">{error}</div>}
      <ContactInfoWarning values={[form.title, form.description]} />
      <ProhibitedServicesWarning values={[form.title, form.description]} />
      <label className="field">Title<input required minLength={3} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label className="field">Description<textarea required minLength={10} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label className="field">Category
        <select
          value={form.category}
          onChange={(e) => {
            const category = e.target.value;
            const match = catalog.find((item) => item.name === category) || categoryByName(category);
            setForm({
              ...form,
              category,
              categoryGroup: match && match.name !== CUSTOM_CATEGORY_NAME ? match.group : form.categoryGroup,
            });
          }}
        >
          <option value={CUSTOM_CATEGORY_NAME}>{CUSTOM_CATEGORY_NAME}</option>
          {catalog.filter((item) => item.name !== CUSTOM_CATEGORY_NAME && item.name !== "Dating").map((item) => (
            <option key={item.slug} value={item.name}>{item.name}</option>
          ))}
        </select>
      </label>
      <label className="field">Category group
        <select value={form.categoryGroup} onChange={(e) => setForm({ ...form, categoryGroup: e.target.value })}>
          {CUSTOM_SERVICE_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
        </select>
      </label>
      <div className="filters">
        <div className="field">
          <span id="help-offer-country-label">Country</span>
          <CountrySelect labelledBy="help-offer-country-label" value={form.country} onChange={(country) => setForm({ ...form, country, currency: currencyForCountry(country) })} />
        </div>
        <label className="field">City<input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
        <label className="field">County<input value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} /></label>
        <label className="field">Postal code<input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></label>
        <label className="field">Rate type
          <select value={form.rateType} onChange={(e) => setForm({ ...form, rateType: e.target.value as "flat" | "hourly" })}>
            <option value="flat">Flat</option>
            <option value="hourly">Hourly</option>
          </select>
        </label>
        <label className="field">Rate<input type="number" min={1} step="0.01" required value={form.rateAmount} onChange={(e) => setForm({ ...form, rateAmount: Number(e.target.value) })} /></label>
        <label className="field">Currency
          <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
            {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
          </select>
        </label>
      </div>
      <button className="btn" type="submit">Post help offered</button>
    </form>
  );
}
