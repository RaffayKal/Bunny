import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  CATEGORY_GROUPS,
  formatMarketplacePrice,
  formatMoney,
  localeForCountry,
  locationLabel,
  type CategorySummary,
  type CustomServiceListing,
  type JobSummary,
  type MarketplaceListingDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useMembershipPrice } from "../lib/membershipPrice";
import { CountrySelect } from "../components/CountrySelect";

type CategoryCacheEntry = {
  categories: CategorySummary[];
  customServices: CustomServiceListing[];
};

type SearchBundle = {
  jobs: JobSummary[];
  listings: MarketplaceListingDto[];
};

const categoryCache = new Map<string, CategoryCacheEntry>();

function categoryCacheKey(q: string, country: string, city: string) {
  return `${q}\0${country}\0${city}`;
}

function readCategoryCache(q: string, country: string, city: string) {
  return categoryCache.get(categoryCacheKey(q, country, city)) || null;
}

function searchParams(q: string, country: string, city: string) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (country) params.set("country", country);
  if (city) params.set("city", city);
  return params;
}

export function HomePage() {
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const cached = readCategoryCache(q, country, city);
  const [categories, setCategories] = useState<CategorySummary[]>(cached?.categories || []);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>(cached?.customServices || []);
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  const [loading, setLoading] = useState(!cached);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const { priceMo } = useMembershipPrice();
  const requestIdRef = useRef(0);
  const resultsRef = useRef<HTMLElement>(null);

  async function load(nextQ = q, nextCountry = country, nextCity = city) {
    const requestId = ++requestIdRef.current;
    const key = categoryCacheKey(nextQ, nextCountry, nextCity);
    const cachedEntry = categoryCache.get(key) || null;
    if (cachedEntry) {
      setCategories(cachedEntry.categories);
      setCustomServices(cachedEntry.customServices);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError("");

    const params = searchParams(nextQ, nextCountry, nextCity);

    const apply = (data: { categories?: CategorySummary[]; customServices?: CustomServiceListing[] }) => {
      const nextCategories = Array.isArray(data.categories) ? data.categories : [];
      const nextCustomServices = Array.isArray(data.customServices) ? data.customServices : [];
      categoryCache.set(key, { categories: nextCategories, customServices: nextCustomServices });
      if (requestId !== requestIdRef.current) return;
      setCategories(nextCategories);
      setCustomServices(nextCustomServices);
      setError("");
    };

    try {
      const data = await api<{ categories: CategorySummary[]; customServices: CustomServiceListing[] }>(`/api/categories?${params.toString()}`);
      apply(data);
    } catch (firstError) {
      try {
        const data = await api<{ categories: CategorySummary[]; customServices: CustomServiceListing[] }>(`/api/categories?${params.toString()}`);
        apply(data);
      } catch (retryError) {
        if (requestId !== requestIdRef.current) return;
        if (!cachedEntry) {
          setCategories([]);
          setCustomServices([]);
        }
        setError(retryError instanceof Error ? retryError.message : firstError instanceof Error ? firstError.message : "Could not load categories");
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }

  async function loadSearchExtras(nextQ = q, nextCountry = country, nextCity = city): Promise<SearchBundle> {
    const params = searchParams(nextQ, nextCountry, nextCity);
    const qs = params.toString();
    const [board, market] = await Promise.allSettled([
      api<{ jobs: JobSummary[] }>(`/api/jobs/board?${qs}`),
      api<{ listings: MarketplaceListingDto[] }>(`/api/marketplace/listings?${qs}`),
    ]);
    return {
      jobs: board.status === "fulfilled" && Array.isArray(board.value.jobs) ? board.value.jobs : [],
      listings: market.status === "fulfilled" && Array.isArray(market.value.listings) ? market.value.listings : [],
    };
  }

  useEffect(() => {
    void load(q, country, city);
    return () => {
      requestIdRef.current += 1;
    };
  }, [q, country, city]);

  async function runSearch(event?: FormEvent) {
    event?.preventDefault();
    setSearching(true);
    setSearched(true);
    setError("");
    try {
      await load(q, country, city);
      const extras = await loadSearchExtras(q, country, city);
      setJobs(extras.jobs);
      setListings(extras.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not search Bunny");
    } finally {
      setSearching(false);
      window.requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  const grouped = useMemo(() => {
    const groups = [...new Set([...CATEGORY_GROUPS, ...categories.map((category) => category.group)])];
    return groups
      .map((group) => ({
        group,
        categories: categories.filter((category) => category.group === group),
      }))
      .filter((entry) => entry.categories.length > 0);
  }, [categories]);

  const jobBoardHref = `/job-board?${searchParams(q, country, city).toString()}`;
  const postJobHref = `/custom-requests/new?${searchParams(q, country, city).toString()}`;
  const marketplaceHref = `/marketplace?${searchParams(q, country, city).toString()}`;
  const hasAnyResults = jobs.length > 0 || categories.length > 0 || customServices.length > 0 || listings.length > 0;

  return (
    <div className="stack home-page">
      <section className="hero">
        <p className="hero-kicker">Bunny — Need someone?</p>
        <h1>Need someone?</h1>
        <p className="hero-subhead">Book local help or meet someone nearby — $0 job fees, $0 lead fees, flat {priceMo} messaging.</p>
        <div className="trust-pills">
          <span className="badge trust">$0 lead fees</span>
          <span className="badge trust">$0 hidden fees</span>
          <span className="badge trust">No spam calls</span>
          <span className="badge trust">No minimum hours</span>
        </div>
        <form className="pill-search" onSubmit={(e) => void runSearch(e)}>
          <input
            aria-label="Search jobs, helpers, or services"
            placeholder="Search jobs, helpers, or services..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <CountrySelect value={country} onChange={setCountry} allowEmpty />
          <input
            aria-label="City, town, or region"
            placeholder="City, town, or region"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
          <button className="pill-search-btn" type="submit" aria-label="Search" disabled={searching}>
            {searching ? "…" : "Search"}
          </button>
        </form>
      </section>

      {searched ? (
        <section ref={resultsRef} className="search-results" id="search-results" aria-live="polite">
          <div className="spread search-results-head">
            <div>
              <p className="showcase-kicker">Search results</p>
              <h2>{q ? `Results for “${q}”` : "Nearby matches"}</h2>
              <p className="muted">
                Open jobs, helper offers, categories, and Marketplace listings
                {country || city ? ` · ${[city, country].filter(Boolean).join(", ")}` : ""}.
              </p>
            </div>
            <div className="row">
              <Link className="btn secondary" to={jobBoardHref}>View all on Job Board</Link>
              <Link className="btn secondary" to={marketplaceHref}>Marketplace</Link>
            </div>
          </div>

          {searching ? <div className="skeleton" style={{ minHeight: 88 }} /> : null}

          <div className="search-results-block">
            <div className="spread">
              <h3>Open Jobs / Posts</h3>
              <Link className="btn secondary" to={jobBoardHref}>View all on Job Board</Link>
            </div>
            {jobs.length > 0 ? (
              <div className="grid jobs">
                {jobs.slice(0, 6).map((job) => (
                  <article key={job.id} className="card search-job-card">
                    <div className="spread">
                      <span className="badge">{job.categoryGroup || job.category}</span>
                      <strong className="job-price">
                        {formatMoney(job.budgetAmount, job.currency, localeForCountry(job.country))}
                        {job.budgetType === "hourly" ? "/hr" : " flat"}
                      </strong>
                    </div>
                    <h3>{job.title}</h3>
                    <p className="muted">{locationLabel(job)}</p>
                    <p>{job.description}</p>
                    <Link className="btn" to={`/jobs/${job.id}`}>View job</Link>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state search-empty">
                <h3>No open jobs matched that search</h3>
                <p className="muted">Search the Job Board, or post this as a job for free.</p>
                <div className="row">
                  <Link className="btn" to={jobBoardHref}>Search Job Board</Link>
                  <Link className="btn secondary" to={postJobHref}>Post this as a job</Link>
                </div>
              </div>
            )}
          </div>

          <div className="search-results-block">
            <h3>Categories</h3>
            {categories.length > 0 ? (
              <div className="grid jobs">
                {categories.slice(0, 6).map((category) => (
                  <Link
                    key={category.slug}
                    className="card"
                    to={`${category.slug === "dating" ? "/dating" : `/categories/${category.slug}`}?${searchParams("", country, city).toString()}`}
                  >
                    <div className="spread">
                      <span style={{ fontSize: 28 }}>{category.icon}</span>
                      <span className="badge">{category.helperCount ? `${category.helperCount} helpers` : "Browse"}</span>
                    </div>
                    <h3 style={{ marginTop: 12 }}>{category.name}</h3>
                    <p className="muted">{category.description}</p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">No categories match that search. Try the Job Board or post a custom job.</p>
            )}
          </div>

          <div className="search-results-block">
            <h3>Helper Offers</h3>
            {customServices.length > 0 ? (
              <div className="grid jobs">
                {customServices.slice(0, 6).map((service) => (
                  <div key={service.id} className="card">
                    <div className="spread">
                      <strong>{service.title}</strong>
                      <span className="badge">{service.categoryGroup}</span>
                    </div>
                    <p className="muted">{service.helper.name} · {locationLabel(service.helper)}</p>
                    <p>{service.description}</p>
                    <p>
                      {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
                      {service.rateType === "hourly" ? "/hr" : " flat"}
                    </p>
                    <Link className="btn" to={`/helpers/${service.helper.id}?service=${service.id}&category=other`}>Book Helper</Link>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No helper offers match that search.</p>
            )}
          </div>

          <div className="search-results-block">
            <div className="spread">
              <h3>Marketplace</h3>
              <Link className="btn secondary" to={marketplaceHref}>Browse Marketplace</Link>
            </div>
            {listings.length > 0 ? (
              <div className="marketplace-grid">
                {listings.slice(0, 4).map((listing) => (
                  <Link key={listing.id} className="marketplace-card" to={`/marketplace/${listing.id}`}>
                    <div className="marketplace-card-body">
                      <strong>{listing.title}</strong>
                      <span className="marketplace-price">{formatMarketplacePrice(listing.priceCents)}</span>
                      <p className="muted">{[listing.city, listing.county].filter(Boolean).join(" · ")}</p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">No Marketplace listings match that search.</p>
            )}
          </div>

          {!searching && !hasAnyResults ? (
            <div className="empty-state">
              <h3>Nothing matched yet</h3>
              <p className="muted">Search the Job Board, browse helpers, or post this as a job.</p>
              <div className="row">
                <Link className="btn" to={jobBoardHref}>Search Job Board</Link>
                <Link className="btn secondary" to={postJobHref}>Post this as a job</Link>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="gold-rule" aria-hidden="true"><span>◆</span></div>

      <section className="showcase-strip" aria-label="Bunny services">
        <article className="showcase-card jobs">
          <p className="showcase-kicker">Local Jobs & Helpers</p>
          <h2>Hire nearby help</h2>
          <p>Post a job for free, compare local rates, and book without lead fees or minimum hours.</p>
          <div className="row">
            <Link className="btn" to="/job-board">Open Job Board</Link>
            <Link className="btn secondary" to="/custom-requests/new">Post a job</Link>
          </div>
        </article>
        <article className="showcase-card dating">
          <p className="showcase-kicker">Bunny Dating</p>
          <h2>Meet someone nearby</h2>
          <p>Browse 18+ profiles, like for free, and open a private match chat when you both say yes.</p>
          <Link className="btn" to="/dating">Open Dating</Link>
        </article>
        <article className="showcase-card market">
          <p className="showcase-kicker">Buy & Sell Marketplace</p>
          <h2>List it locally</h2>
          <p>Photo-first listings with $0 listing fees, $0 seller commissions, and always-visible prices.</p>
          <div className="row">
            <Link className="btn" to="/marketplace">Browse Marketplace</Link>
            <Link className="btn secondary" to="/marketplace/sell">Sell an Item</Link>
          </div>
        </article>
      </section>

      <section className="how-strip" aria-label="How Bunny works">
        <article className="how-card">
          <span className="how-num">01</span>
          <h3>Choose nearby help</h3>
          <p>Pick a category, including Dating, then filter by country or city.</p>
        </article>
        <article className="how-card">
          <span className="how-num">02</span>
          <h3>Book or match</h3>
          <p>Hire a helper, or like a Dating profile and open a private match chat.</p>
        </article>
        <article className="how-card">
          <span className="how-num">03</span>
          <h3>Pay with confidence</h3>
          <p>For jobs, the helper checks in with a PIN, uploads proof, then you sign off.</p>
        </article>
      </section>

      {(q || customServices.length > 0) && !searched && (
        <section className="category-group">
          <h2>Custom services</h2>
          <div className="grid jobs">
            {customServices.map((service) => (
              <div key={service.id} className="card">
                <div className="spread">
                  <strong>{service.title}</strong>
                  <span className="badge">{service.categoryGroup}</span>
                </div>
                <p className="muted">{service.helper.name} · {locationLabel(service.helper)}</p>
                <p>{service.description}</p>
                <p>
                  {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
                  {service.rateType === "hourly" ? "/hr" : " flat"}
                </p>
                <Link className="btn" to={`/helpers/${service.helper.id}?service=${service.id}&category=other`}>Book Helper</Link>
              </div>
            ))}
          </div>
          {customServices.length === 0 && q && <p className="muted">No custom services match that search.</p>}
        </section>
      )}

      <div className="marketplace-pills" aria-label="Category shortcuts">
        {categories.slice(0, 10).map((category) => (
          <Link
            key={category.slug}
            className="btn secondary"
            to={`${category.slug === "dating" ? "/dating" : `/categories/${category.slug}`}`}
          >
            {category.icon} {category.name}
          </Link>
        ))}
      </div>
      <div id="categories" />
      {loading && categories.length === 0 ? <p className="muted">Loading categories…</p> : null}
      {error && categories.length === 0 ? (
        <div className="error">
          {error}{" "}
          <button className="btn secondary" type="button" onClick={() => void load()}>Try again</button>
        </div>
      ) : null}
      {grouped.map((entry) => (
        <section key={entry.group} className="category-group">
          <h2>{entry.group}</h2>
          <div className="grid jobs">
            {entry.categories.map((category) => (
              <Link
                key={category.slug}
                className="card"
                to={`${category.slug === "dating" ? "/dating" : `/categories/${category.slug}`}?${new URLSearchParams({
                  ...(country ? { country } : {}),
                  ...(city ? { city } : {}),
                }).toString()}`}
              >
                <div className="spread">
                  <span style={{ fontSize: 28 }}>{category.icon}</span>
                  {category.helperCount ? (
                    <span className="badge">{category.helperCount} {category.helperCount === 1 ? "helper" : "helpers"}</span>
                  ) : (
                    <span className="badge">{category.slug === "dating" ? "Open Dating" : "Browse helpers"}</span>
                  )}
                </div>
                <h3 style={{ marginTop: 12 }}>{category.name}</h3>
                <p className="muted">{category.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {!loading && !error && categories.length === 0 && !searched && (
        <p className="muted">{q || country || city ? "No categories match that search." : "No categories are available right now."}</p>
      )}
    </div>
  );
}
