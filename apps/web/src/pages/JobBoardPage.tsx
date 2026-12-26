import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CATEGORY_GROUPS, formatMoney, localeForCountry, locationLabel, type CategorySummary, type JobSummary } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { contactInfoError } from "@bunny/shared";
import { withReturnTo } from "../lib/drafts";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function JobBoardPage() {
  const { user } = useAuth();
  const { items: alerts, error: alertError, dismiss, dismissAll } = useAvailabilityAlerts();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [counties, setCounties] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [county, setCounty] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [offerJobId, setOfferJobId] = useState("");
  const [message, setMessage] = useState("");
  const [proposedAmount, setProposedAmount] = useState(0);
  const openJobs = jobs.filter((job) => job.poster.id !== user?.id);

  const countySuggestions = useMemo(() => {
    const needle = county.trim().toLowerCase();
    if (!needle) return counties;
    return counties.filter((item) => item.toLowerCase().includes(needle));
  }, [counties, county]);

  async function load(nextCounty = county) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (nextCounty) params.set("county", nextCounty);
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    if (category) params.set("category", category);
    const data = await api<{ jobs: JobSummary[]; counties: string[] }>(`/api/jobs/board?${params.toString()}`);
    setJobs(data.jobs);
    setCounties(data.counties || []);
  }

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(data.categories || []));
  }, []);

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [user?.id]);

  function applyCounty(nextCounty: string) {
    setCounty(nextCounty);
    void load(nextCounty).catch((err) => setError(err.message));
  }

  async function sendOffer(e: FormEvent, job: JobSummary) {
    e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    const blocked = contactInfoError(message);
    if (blocked) {
      setError(blocked);
      return;
    }
    setError("");
    setNotice("");
    try {
      await api(`/api/jobs/${job.id}/offers`, {
        method: "POST",
        body: JSON.stringify({ message, proposedAmount: Number(proposedAmount) }),
      });
      setNotice(`Offer sent for ${job.title}.`);
      setOfferJobId("");
      setMessage("");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate(withReturnTo("/membership", "/job-board"));
      else setError(err instanceof Error ? err.message : "Could not send offer");
    }
  }

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>Job Board</h1>
          <p className="muted">Workers can browse open jobs hirers are seeking help with, then filter by any county, country, city, or category.</p>
        </div>
        <Link className="btn" to="/custom-requests/new">Post a job</Link>
      </div>
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      {user ? <AvailabilityAlerts items={alerts} membershipActive={user.membershipActive} onDismiss={(id) => void dismiss(id)} onDismissAll={() => void dismissAll()} error={alertError} /> : null}
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load().catch((err) => setError(err.message));
        }}
      >
        <input
          placeholder="Search any county"
          value={county}
          onChange={(e) => setCounty(e.target.value)}
          aria-label="County"
        />
        <CountrySelect value={country} onChange={setCountry} allowEmpty />
        <input aria-label="City" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {CATEGORY_GROUPS.map((group) => (
            <optgroup key={group} label={group}>
              <option value={group}>{group}</option>
              {catalog.filter((item) => item.group === group).map((item) => (
                <option key={item.slug} value={item.name}>{item.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <input aria-label="Search jobs" placeholder="Search jobs" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" type="submit">Filter jobs</button>
      </form>
      <div className="county-chips">
        <button type="button" className={!county ? "active" : ""} onClick={() => applyCounty("")}>All counties</button>
        {countySuggestions.map((item) => (
          <button key={item} type="button" className={county === item ? "active" : ""} onClick={() => applyCounty(item)}>
            {item}
          </button>
        ))}
      </div>

      <div className="grid jobs">
        {openJobs.map((job) => (
          <article key={job.id} className="card">
            <div className="spread">
              <span className="badge">{job.categoryGroup || job.category}</span>
              <strong>
                {formatMoney(job.budgetAmount, job.currency, localeForCountry(job.country))}
                {job.budgetType === "hourly" ? "/hr" : " flat"}
              </strong>
            </div>
            <h3 style={{ marginTop: 12 }}>{job.title}</h3>
            <p className="muted">{locationLabel(job)}</p>
            <p>{job.description}</p>
            <p className="muted">
              {job.preferredDate || "Flexible date"}
              {job.preferredTime ? ` · ${job.preferredTime}` : ""}
              {` · ${job.poster.name}`}
            </p>
            <div className="row">
              <Link className="btn secondary" to={`/custom-requests/${job.id}`}>View job</Link>
              {user && !user.membershipActive ? (
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setError("");
                    setNotice("");
                    void api(`/api/jobs/${job.id}/available`, { method: "POST" })
                      .then(() => setNotice(`The hirer was notified that you are available for ${job.title}.`))
                      .catch((err) => setError(err instanceof Error ? err.message : "Could not notify the hirer"));
                  }}
                >
                  I'm available
                </button>
              ) : (
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setOfferJobId(job.id);
                    setProposedAmount(job.budgetAmount);
                    setMessage("");
                    setNotice("");
                  }}
                >
                  Offer to Help
                </button>
              )}
            </div>
            {offerJobId === job.id && (
              <form className="stack" style={{ marginTop: 12 }} onSubmit={(e) => void sendOffer(e, job)}>
                <label className="field">Short note
                  <textarea required minLength={8} value={message} onChange={(e) => setMessage(e.target.value)} />
                </label>
                <ContactInfoWarning values={[message]} />
                <label className="field">Proposed rate
                  <input type="number" min={1} step="0.01" required value={proposedAmount} onChange={(e) => setProposedAmount(Number(e.target.value))} />
                </label>
                <button className="btn" type="submit">Send offer</button>
              </form>
            )}
          </article>
        ))}
      </div>
      {openJobs.length === 0 && <p className="muted">No open jobs match those county or location filters.</p>}
    </div>
  );
}
