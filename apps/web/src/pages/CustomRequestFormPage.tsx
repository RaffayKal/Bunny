import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  CURRENCIES,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  CUSTOM_SERVICE_GROUPS,
  NO_MINIMUM_HOURS_NOTE,
  contactInfoError,
  currencyForCountry,
  type JobSummary,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { clearDraft, loadDraft, saveDraft, withReturnTo } from "../lib/drafts";
import { useMembershipPrice } from "../lib/membershipPrice";
import { CountrySelect } from "../components/CountrySelect";
import { ContactInfoWarning } from "../components/ContactInfoWarning";

export function CustomRequestFormPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const { priceLabel } = useMembershipPrice();
  const navigate = useNavigate();
  const location = useLocation();
  const draftKey = `bunny_custom_request_draft_${id || "new"}`;
  const returnTo = `${location.pathname}${location.search}`;
  const [error, setError] = useState("");
  const [form, setForm] = useState(() => loadDraft<{
    title: string;
    description: string;
    categoryGroup: string;
    country: string;
    city: string;
    county: string;
    neighborhood: string;
    postalCode: string;
    preferredDate: string;
    preferredTime: string;
    budgetType: "flat" | "hourly";
    budgetAmount: number;
    currency: string;
    hours: string;
  }>(draftKey) || {
    title: "",
    description: "",
    categoryGroup: CUSTOM_SERVICE_DEFAULT_GROUP,
    country: user?.country || "US",
    city: user?.city || "",
    county: "",
    neighborhood: "",
    postalCode: user?.postalCode || "",
    preferredDate: "",
    preferredTime: "",
    budgetType: "flat" as "flat" | "hourly",
    budgetAmount: 40,
    currency: user?.currency || "USD",
    hours: "",
  });

  useEffect(() => {
    if (id) return;
    saveDraft(draftKey, form);
  }, [draftKey, form, id]);

  useEffect(() => {
    if (id) return;
    const applyDraft = () => {
      const draft = loadDraft<typeof form>(draftKey);
      if (!draft?.title) return;
      setForm((current) => ({
        ...current,
        title: draft.title,
        description: draft.description,
        categoryGroup: draft.categoryGroup || current.categoryGroup,
        budgetType: draft.budgetType || current.budgetType,
        budgetAmount: draft.budgetAmount || current.budgetAmount,
        currency: draft.currency || current.currency,
      }));
    };
    window.addEventListener("bunny-assistant-draft", applyDraft);
    return () => window.removeEventListener("bunny-assistant-draft", applyDraft);
  }, [draftKey, id]);

  useEffect(() => {
    if (id || loading || !user) return;
    setForm((current) => ({
      ...current,
      country: current.city ? current.country : user.country || current.country,
      city: current.city || user.city || "",
      postalCode: current.postalCode || user.postalCode || "",
      currency: current.city ? current.currency : user.currency || current.currency,
    }));
  }, [id, loading, user]);

  useEffect(() => {
    if (!id) return;
    api<{ request: JobSummary }>(`/api/custom-requests/${id}`)
      .then((data) => {
        setForm({
          title: data.request.title,
          description: data.request.description,
          categoryGroup: data.request.categoryGroup || CUSTOM_SERVICE_DEFAULT_GROUP,
          country: data.request.country,
          city: data.request.city,
          county: data.request.county || "",
          neighborhood: data.request.neighborhood || "",
          postalCode: data.request.postalCode,
          preferredDate: data.request.preferredDate,
          preferredTime: data.request.preferredTime,
          budgetType: data.request.budgetType,
          budgetAmount: data.request.budgetAmount,
          currency: data.request.currency,
          hours: data.request.hours ? String(data.request.hours) : "",
        });
      })
      .catch((err) => setError(err.message));
  }, [id]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      saveDraft(draftKey, form);
      navigate(withReturnTo("/login", returnTo));
      return;
    }
    const blocked = contactInfoError(form.title, form.description, form.neighborhood);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    try {
      const payload = {
        ...form,
        budgetAmount: Number(form.budgetAmount),
        hours: Number(form.hours) > 0 ? Number(form.hours) : undefined,
      };
      const data = id
        ? await api<{ request: JobSummary }>(`/api/custom-requests/${id}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await api<{ request: JobSummary }>("/api/custom-requests", { method: "POST", body: JSON.stringify(payload) });
      clearDraft(draftKey);
      navigate(`/custom-requests/${data.request.id}`);
    } catch (err) {
      saveDraft(draftKey, form);
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate(withReturnTo("/membership", returnTo));
      else setError(err instanceof Error ? err.message : "Could not save custom request");
    }
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <p className="muted"><Link to="/custom-requests">Custom Requests</Link></p>
      <h1>{id ? "Edit custom job" : "Post Custom Job"}</h1>
      {!user && <p className="notice">Sign in to post a custom job for free. <Link to={withReturnTo("/login", returnTo)}>Sign in</Link></p>}
      {user && !user.membershipActive && <p className="notice">Posting is free. An active {priceLabel} membership is required later to hire a helper.</p>}
      {error && <div className="error">{error}</div>}
      <ContactInfoWarning values={[form.title, form.description, form.neighborhood]} />
      <label className="field">Title<input required minLength={3} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label className="field">Description<textarea required minLength={10} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <label className="field">Category group
        <select value={form.categoryGroup} onChange={(e) => setForm({ ...form, categoryGroup: e.target.value })}>
          {CUSTOM_SERVICE_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
        </select>
      </label>
      <div className="filters">
        <label className="field">Country
          <CountrySelect
            value={form.country}
            onChange={(country) => setForm({ ...form, country, currency: currencyForCountry(country) })}
          />
        </label>
        <label className="field">City<input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
        <label className="field">County<input value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} placeholder="Baltimore County, Greater London…" /></label>
        <label className="field">Neighborhood<input value={form.neighborhood} onChange={(e) => setForm({ ...form, neighborhood: e.target.value })} placeholder="Optional neighborhood" /></label>
        <label className="field">Postal code<input required value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></label>
        <label className="field">Preferred date<input type="date" value={form.preferredDate} onChange={(e) => setForm({ ...form, preferredDate: e.target.value })} /></label>
        <label className="field">Preferred time<input type="time" value={form.preferredTime} onChange={(e) => setForm({ ...form, preferredTime: e.target.value })} /></label>
        <label className="field">Budget type
          <select value={form.budgetType} onChange={(e) => setForm({ ...form, budgetType: e.target.value as "flat" | "hourly" })}>
            <option value="flat">Flat</option>
            <option value="hourly">Hourly</option>
          </select>
        </label>
        <label className="field">Budget amount<input type="number" min={1} step="0.01" required value={form.budgetAmount} onChange={(e) => setForm({ ...form, budgetAmount: Number(e.target.value) })} /></label>
        <label className="field">Currency
          <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
            {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
          </select>
        </label>
        <label className="field">Hours (optional)<input type="number" min={0} step="any" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></label>
      </div>
      <p className="muted">{NO_MINIMUM_HOURS_NOTE}. A flat budget is enough; hours are optional.</p>
      <button className="btn" type="submit">{id ? "Save changes" : "Post custom job"}</button>
    </form>
  );
}
