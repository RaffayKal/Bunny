import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CATEGORY_GROUPS, formatMoney, localeForCountry, locationLabel, paidJobCategories, type CategorySummary, type JobSummary, type OfferedServiceListing } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "../components/EditorialPhoto";
import { RoyalCorners, RoyalMember, RoyalPageCrest } from "../components/RoyalChrome";
import { contactInfoError } from "@bunny/shared";
import { withReturnTo } from "../lib/drafts";
import { useRoyalLocation } from "../lib/location";
import { appendGeoParams } from "../lib/geo";
import { DistancePill } from "../components/DistancePill";
import { LocationDiscoverControls } from "../components/LocationDiscoverControls";
import { JobBoardServices } from "../components/JobBoardServices";

export function JobBoardPage() {
  const { user } = useAuth();
  const { latitude, longitude, radiusMiles } = useRoyalLocation();
  const navigate = useNavigate();
  const location = useLocation();
  const [search] = useSearchParams();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [services, setServices] = useState<OfferedServiceListing[]>([]);
  const [counties, setCounties] = useState<string[]>([]);
  const [q, setQ] = useState(search.get("q") || "");
  const [county, setCounty] = useState("");
  const [country, setCountry] = useState(search.get("country") || "");
  const [city, setCity] = useState(search.get("city") || "");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [catalog, setCatalog] = useState<CategorySummary[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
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
    if (sort) params.set("sort", sort);
    appendGeoParams(params, { latitude, longitude, radiusMiles });
    const data = await api<{ jobs: JobSummary[]; counties: string[]; services?: OfferedServiceListing[] }>(`/api/jobs/board?${params.toString()}`);
    setJobs(data.jobs);
    setServices(data.services || []);
    setCounties(data.counties || []);
    setLoaded(true);
  }

  useEffect(() => {
    void api<{ categories: CategorySummary[] }>("/api/meta").then((data) => setCatalog(paidJobCategories(data.categories || [])));
  }, []);

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [user?.id, sort, category, latitude, longitude, radiusMiles, location.key]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load().catch((err) => setError(err.message));
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user?.id, sort, category, latitude, longitude, radiusMiles, q, county, country, city]);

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
    <div className="stack job-board-page royal-feed-page">
      <RoyalPageCrest
        crest="/ornaments/crest-jobs.png"
        title="Job Board"
        subtitle="Browse open jobs and helper services. Filter by county, country, city, or category."
        action={<Link className="btn" to="/custom-requests/new">Post a job</Link>}
      />
      {error && <div className="error">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      <form
        className="pill-search job-search"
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
        <input aria-label="Search jobs and services" placeholder="Search jobs or services" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Sort jobs" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Newest</option>
          <option value="highest_budget">Highest budget</option>
          <option value="lowest_budget">Lowest budget</option>
        </select>
        <button className="btn job-search-submit" type="submit">Show {openJobs.length} jobs · {services.length} services</button>
      </form>
      <LocationDiscoverControls />
      <div className="marketplace-pills" aria-label="Job categories">
        <button type="button" className={!category ? "active" : ""} onClick={() => { setCategory(""); void load().catch((err) => setError(err.message)); }}>All categories</button>
        {catalog.slice(0, 12).map((item) => (
          <button
            key={item.slug}
            type="button"
            className={category === item.name ? "active" : ""}
            onClick={() => setCategory(item.name)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className="county-chips">
        <button type="button" className={!county ? "active" : ""} onClick={() => applyCounty("")}>All counties</button>
        {countySuggestions.map((item) => (
          <button key={item} type="button" className={county === item ? "active" : ""} onClick={() => applyCounty(item)}>
            {item}
          </button>
        ))}
      </div>

      <nav className="job-board-jump" aria-label="Job Board sections">
        <a href="#job-board-jobs-heading">Open jobs</a>
        <a href="#job-board-services-heading">Helper services</a>
      </nav>

      {loaded && openJobs.length === 0 ? <JobBoardServices services={services} catalog={catalog} /> : null}

      <section className="job-board-section" aria-labelledby="job-board-jobs-heading">
        <div className="spread">
          <h2 id="job-board-jobs-heading">Open jobs</h2>
          <p className="muted">{openJobs.length} open {openJobs.length === 1 ? "job" : "jobs"}</p>
        </div>
      <div className="royal-feed-band">
      <div className="royal-near-grid">
        {openJobs.map((job) => (
          <article key={job.id} className="royal-listing">
            <Link className="royal-listing-photo" to={`/jobs/${job.id}`}>
              <EditorialPhoto
                fallback={editorialForKind("job", job.category, job.title)}
                alt={editorialAltForKind("job", job.category, job.title)}
              />
            </Link>
            <div className="royal-listing-body">
              <div>
                <h3>{job.title}</h3>
                <p className="royal-price">
                  {formatMoney(job.budgetAmount, job.currency, localeForCountry(job.country))}
                  {job.budgetType === "hourly" ? "/hr" : ""}
                </p>
                <p className="muted">{locationLabel(job)}</p>
                <DistancePill miles={job.distanceMiles} />
              </div>
              <RoyalMember name={job.poster.name} />
            </div>
            <div className="royal-listing-actions">
            <div className="row">
              <Link className="btn secondary" to={`/jobs/${job.id}`}>View job</Link>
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
            </div>
            <RoyalCorners />
          </article>
        ))}
      </div>
      </div>
      {openJobs.length === 0 && (
        <div className="empty-state">
          <h2>No open jobs match those filters</h2>
          <p className="muted">
            {services.length > 0
              ? "Helper services are listed on this board. Try another county, or post a job if you need help."
              : "Try another county, or post a job if you need help."}
          </p>
          <Link className="btn" to="/custom-requests/new">Post a job</Link>
        </div>
      )}
      </section>

      {loaded && openJobs.length > 0 ? <JobBoardServices services={services} catalog={catalog} /> : null}
    </div>
  );
}
