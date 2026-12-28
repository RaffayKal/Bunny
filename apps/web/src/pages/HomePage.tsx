import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CATEGORY_GROUPS,
  formatMarketplacePrice,
  formatMoney,
  localeForCountry,
  locationLabel,
  paidJobCategories,
  type CategorySummary,
  type CustomServiceListing,
  type DatingProfileDto,
  type JobSummary,
  type MarketplaceListingDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useRoyalLocation } from "../lib/location";
import { LocationDiscoverControls } from "../components/LocationDiscoverControls";
import { EditorialPhoto, editorialAltForKind, editorialForKind, photoLooksReal } from "../components/EditorialPhoto";
import { BRAND_TAGLINE, CardCorner, DividerGem, RoyalShowpiece } from "../components/Ornaments";
import { IconSearch } from "../components/RoyalIcons";
import { HomeCrests, HomeHeroActions, HomeHeroIntro, HomeProtectStrip } from "../components/HomeHeroIntro";
import { usePlatformControls } from "../lib/platformControls";
import { DistancePill } from "../components/DistancePill";
import { appendGeoParams } from "../lib/geo";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

type CategoryCacheEntry = {
  categories: CategorySummary[];
  customServices: CustomServiceListing[];
};

type SearchBundle = {
  jobs: JobSummary[];
  listings: MarketplaceListingDto[];
};

type NearbyCard =
  | { kind: "job"; id: string; job: JobSummary }
  | { kind: "listing"; id: string; listing: MarketplaceListingDto }
  | { kind: "dating"; id: string; profile: DatingProfileDto };

const categoryCache = new Map<string, CategoryCacheEntry>();

export function clearHomeCategoryCache() {
  categoryCache.clear();
}

function categoryCacheKey(q: string, country: string, city: string) {
  return `${q}\0${country}\0${city}`;
}

function readCategoryCache(q: string, country: string, city: string) {
  return categoryCache.get(categoryCacheKey(q, country, city)) || null;
}

function searchParams(
  q: string,
  country: string,
  city: string,
  geo?: { latitude?: number | null; longitude?: number | null; radiusMiles?: number | null },
) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (country) params.set("country", country);
  if (city) params.set("city", city);
  return appendGeoParams(params, geo || {});
}

function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function MemberAvatar({ name, photoUrl }: { name: string; photoUrl?: string }) {
  const [realPhoto, setRealPhoto] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRealPhoto(false);
    if (!photoUrl) return;
    void photoLooksReal(photoUrl).then((ok) => {
      if (!cancelled) setRealPhoto(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [photoUrl]);

  return (
    <span className="royal-avatar">
      {realPhoto && photoUrl ? <EditorialPhoto src={photoUrl} fallback="/editorial/dating.jpg" alt="" /> : <span className="royal-avatar-fallback">{initialsFor(name) || "B"}</span>}
      <img className="royal-avatar-ring" src="/ornaments/avatar-ring.png" alt="" />
    </span>
  );
}

function ListingCorners() {
  return (
    <>
      <CardCorner className="royal-listing-corner left" />
      <CardCorner className="royal-listing-corner right" />
    </>
  );
}

export function HomePage() {
  const { user, logout } = useAuth();
  const { datingEnabled, loaded: controlsLoaded } = usePlatformControls();
  const [params] = useSearchParams();
  const { country, city, latitude, longitude, radiusMiles } = useRoyalLocation();
  const [q, setQ] = useState("");
  const cached = readCategoryCache(q, country, city);
  const [categories, setCategories] = useState<CategorySummary[]>(cached?.categories || []);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>(cached?.customServices || []);
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  const [nearbyJobs, setNearbyJobs] = useState<JobSummary[]>([]);
  const [nearbyListings, setNearbyListings] = useState<MarketplaceListingDto[]>([]);
  const [nearbyDating, setNearbyDating] = useState<DatingProfileDto[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [loading, setLoading] = useState(!cached);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const loadSeqRef = useRef(0);
  const nearbySeqRef = useRef(0);
  const resultsRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  async function load(nextQ = q, nextCountry = country, nextCity = city) {
    const requestId = ++loadSeqRef.current;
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

    const nextParams = searchParams(nextQ, nextCountry, nextCity, { latitude, longitude, radiusMiles });

    const apply = (data: { categories?: CategorySummary[]; customServices?: CustomServiceListing[] }) => {
      const nextCategories = paidJobCategories(Array.isArray(data.categories) ? data.categories : []);
      const nextCustomServices = Array.isArray(data.customServices) ? data.customServices : [];
      categoryCache.set(key, { categories: nextCategories, customServices: nextCustomServices });
      if (!isCurrentLoad(loadSeqRef, requestId)) return;
      setCategories(nextCategories);
      setCustomServices(nextCustomServices);
      setError("");
    };

    try {
      const data = await api<{ categories: CategorySummary[]; customServices: CustomServiceListing[] }>(`/api/categories?${nextParams.toString()}`);
      apply(data);
    } catch (firstError) {
      try {
        const data = await api<{ categories: CategorySummary[]; customServices: CustomServiceListing[] }>(`/api/categories?${nextParams.toString()}`);
        apply(data);
      } catch (retryError) {
        if (!isCurrentLoad(loadSeqRef, requestId)) return;
        if (!cachedEntry) {
          setCategories([]);
          setCustomServices([]);
        }
        setError(retryError instanceof Error ? retryError.message : firstError instanceof Error ? firstError.message : "Could not load categories");
      }
    } finally {
      if (isCurrentLoad(loadSeqRef, requestId)) setLoading(false);
    }
  }

  async function loadSearchExtras(nextQ = q, nextCountry = country, nextCity = city): Promise<SearchBundle> {
    const nextParams = searchParams(nextQ, nextCountry, nextCity, { latitude, longitude, radiusMiles });
    const qs = nextParams.toString();
    const [board, market] = await Promise.allSettled([
      api<{ jobs: JobSummary[] }>(`/api/jobs/board?${qs}`),
      api<{ listings: MarketplaceListingDto[] }>(`/api/marketplace/listings?${qs}`),
    ]);
    return {
      jobs: board.status === "fulfilled" && Array.isArray(board.value.jobs) ? board.value.jobs : [],
      listings: market.status === "fulfilled" && Array.isArray(market.value.listings) ? market.value.listings : [],
    };
  }

  async function loadNearby(nextCountry = country, nextCity = city) {
    const seq = ++nearbySeqRef.current;
    setNearbyLoading(true);
    const nextParams = searchParams("", nextCountry, nextCity, { latitude, longitude, radiusMiles });
    const qs = nextParams.toString();
    const [board, market, dating] = await Promise.allSettled([
      api<{ jobs: JobSummary[] }>(`/api/jobs/board?${qs}`),
      api<{ listings: MarketplaceListingDto[] }>(`/api/marketplace/listings?${qs}`),
      user && controlsLoaded && datingEnabled ? api<{ profiles: DatingProfileDto[] }>(`/api/dating?${qs}`) : Promise.resolve({ profiles: [] as DatingProfileDto[] }),
    ]);
    if (!isCurrentLoad(nearbySeqRef, seq)) return;
    setNearbyJobs(board.status === "fulfilled" && Array.isArray(board.value.jobs) ? board.value.jobs : []);
    setNearbyListings(market.status === "fulfilled" && Array.isArray(market.value.listings) ? market.value.listings : []);
    setNearbyDating(dating.status === "fulfilled" && Array.isArray(dating.value.profiles) ? dating.value.profiles : []);
    setNearbyLoading(false);
  }

  useEffect(() => {
    void load(q, country, city);
    return () => {
      loadSeqRef.current += 1;
    };
  }, [q, country, city, latitude, longitude, radiusMiles]);

  useEffect(() => {
    void loadNearby(country, city);
  }, [country, city, latitude, longitude, radiusMiles, user?.id, datingEnabled, controlsLoaded]);

  useLiveReload(() => {
    clearHomeCategoryCache();
    void load(q, country, city);
    void loadNearby(country, city);
  });

  useEffect(() => {
    if (params.get("search") === "1") {
      searchInputRef.current?.focus();
      searchInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [params]);

  async function runSearch(event?: FormEvent) {
    event?.preventDefault();
    setSearching(true);
    setSearched(true);
    setError("");
    try {
      await load(q, country, city);
      const seq = loadSeqRef.current;
      const extras = await loadSearchExtras(q, country, city);
      if (!isCurrentLoad(loadSeqRef, seq)) return;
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

  const nearbyCards = useMemo<NearbyCard[]>(() => {
    const cards: NearbyCard[] = [
      ...nearbyListings.slice(0, 4).map((listing) => ({ kind: "listing" as const, id: `listing-${listing.id}`, listing })),
      ...nearbyJobs.slice(0, 4).map((job) => ({ kind: "job" as const, id: `job-${job.id}`, job })),
      ...(datingEnabled ? nearbyDating.slice(0, 4).map((profile) => ({ kind: "dating" as const, id: `dating-${profile.userId}`, profile })) : []),
    ];
    return cards.slice(0, 8);
  }, [datingEnabled, nearbyDating, nearbyJobs, nearbyListings]);

  const jobBoardHref = `/job-board?${searchParams(q, country, city).toString()}`;
  const postJobHref = `/custom-requests/new?${searchParams(q, country, city).toString()}`;
  const marketplaceHref = `/marketplace?${searchParams(q, country, city).toString()}`;
  const hasAnyResults = jobs.length > 0 || categories.length > 0 || customServices.length > 0 || listings.length > 0;
  const { locationText } = useRoyalLocation();

  return (
    <div className="royal-home">
      <RoyalShowpiece subtitle={locationText || BRAND_TAGLINE} />

      <HomeHeroIntro datingEnabled={datingEnabled} />

      <LocationDiscoverControls />

      <form className="royal-search" onSubmit={(e) => void runSearch(e)}>
        <input
          ref={searchInputRef}
          aria-label="Search jobs, helpers, or services"
          placeholder="Search..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="royal-search-btn" type="submit" aria-label="Search" disabled={searching}>
          {searching ? "…" : <IconSearch />}
        </button>
      </form>

      <HomeHeroActions datingEnabled={datingEnabled} />
      <HomeProtectStrip />

      <HomeCrests datingEnabled={datingEnabled} />

      <div className="royal-divider" aria-hidden="true">
        <DividerGem />
      </div>

      {searched ? (
        <section ref={resultsRef} className="search-results royal-search-results" id="search-results" aria-live="polite">
          <div className="spread search-results-head">
            <div>
              <p className="royal-kicker">Search results</p>
              <h2>{q ? `Results for “${q}”` : "Nearby matches"}</h2>
              <p className="muted">
                Open jobs, helper offers, categories, and Marketplace listings
                {locationText ? ` · ${locationText}` : ""}.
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
                    to={`/categories/${category.slug}?${searchParams("", country, city).toString()}`}
                  >
                    <div className="spread">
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

      <section className="royal-near" aria-label="Near you">
        <div className="royal-near-inner">
          <h2>Near you</h2>
          {nearbyLoading ? <div className="skeleton" style={{ minHeight: 180 }} /> : null}
          {!nearbyLoading && nearbyCards.length > 0 ? (
            <div className="royal-near-grid">
              {nearbyCards.map((card) => {
                if (card.kind === "listing") {
                  const listing = card.listing;
                  const cover = listing.coverPhoto?.url || listing.photos[0]?.url;
                  return (
                    <Link key={card.id} className="royal-listing" to={`/marketplace/${listing.id}`}>
                      <div className="royal-listing-photo">
                        <EditorialPhoto
                          src={cover}
                          fallback={editorialForKind("listing", listing.category, listing.title)}
                          alt={listing.title}
                          fallbackAlt={editorialAltForKind("listing", listing.category, listing.title)}
                        />
                      </div>
                      <div className="royal-listing-body">
                        <div>
                          <h3>{listing.title}</h3>
                          <p className="royal-price">{formatMarketplacePrice(listing.priceCents)}</p>
                          <DistancePill miles={listing.distanceMiles} />
                        </div>
                        <MemberAvatar name={listing.seller.name} />
                      </div>
                      <ListingCorners />
                    </Link>
                  );
                }
                if (card.kind === "job") {
                  const job = card.job;
                  const href = job.isCustomRequest && job.status === "open" ? `/custom-requests/${job.id}` : `/jobs/${job.id}`;
                  return (
                    <Link key={card.id} className="royal-listing" to={href}>
                      <div className="royal-listing-photo">
                        <EditorialPhoto
                          fallback={editorialForKind("job", job.category, job.title)}
                          alt={editorialAltForKind("job", job.category, job.title)}
                        />
                      </div>
                      <div className="royal-listing-body">
                        <div>
                          <h3>{job.title}</h3>
                          <p className="royal-price">
                            {formatMoney(job.budgetAmount, job.currency, localeForCountry(job.country))}
                            {job.budgetType === "hourly" ? "/hr" : ""}
                          </p>
                          <DistancePill miles={job.distanceMiles} />
                        </div>
                        <MemberAvatar name={job.poster.name} />
                      </div>
                      <ListingCorners />
                    </Link>
                  );
                }
                const profile = card.profile;
                const photo = profile.photos.find((item) => item.isPrimary)?.url || profile.photos[0]?.url;
                return (
                  <Link key={card.id} className="royal-listing" to={`/dating/${profile.userId}`}>
                    <div className="royal-listing-photo">
                      <EditorialPhoto
                        src={photo}
                        fallback={editorialForKind("dating")}
                        alt={profile.name}
                        fallbackAlt={editorialAltForKind("dating")}
                      />
                    </div>
                    <div className="royal-listing-body">
                      <div>
                        <h3>{profile.age ? `${profile.name}, ${profile.age}` : profile.name}</h3>
                        <p className="royal-price">{profile.city || "Nearby"}</p>
                        <DistancePill miles={profile.distanceMiles} />
                      </div>
                      <MemberAvatar name={profile.name} photoUrl={photo} />
                    </div>
                    <ListingCorners />
                  </Link>
                );
              })}
            </div>
          ) : null}
          {!nearbyLoading && nearbyCards.length === 0 ? (
            <div className="royal-empty">
              <h3>Nothing nearby yet</h3>
              <p>{datingEnabled ? "Be the first to post a job, listing, or Dating profile in this area. Posting is free." : "Be the first to post a job or listing in this area. Posting is free."}</p>
              <Link className="royal-cta" to="/custom-requests/new">Post for free</Link>
            </div>
          ) : null}
        </div>
      </section>

      <section className="royal-more" aria-label="More on Bunny">
        <div className="royal-more-actions">
          <Link className="royal-cta" to="/custom-requests/new">Post a job</Link>
          <Link className="btn secondary" to="/marketplace/sell">Sell an item</Link>
          <Link className="btn secondary" to="/custom-requests">Custom requests</Link>
          <Link className="btn secondary" to="/job-board">Open Job Board</Link>
        </div>

        {q && !searched && (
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

        <div id="categories" />
        <details className="royal-browse">
          <summary>Browse all categories</summary>
          {loading && categories.length === 0 ? <p className="muted">Loading categories…</p> : null}
          {error && categories.length === 0 ? (
            <div className="error">
              {error}{" "}
              <button className="btn secondary" type="button" onClick={() => void load()}>Try again</button>
            </div>
          ) : null}
          {grouped.map((entry) => (
            <section key={entry.group} className="category-group royal-category-group">
              <h2>{entry.group}</h2>
              <div className="royal-category-links">
                {entry.categories.map((category) => (
                  <Link
                    key={category.slug}
                    className="royal-category-link"
                    to={`/categories/${category.slug}?${new URLSearchParams({
                      ...(country ? { country } : {}),
                      ...(city ? { city } : {}),
                    }).toString()}`}
                  >
                    {category.name}
                  </Link>
                ))}
              </div>
            </section>
          ))}
          {!loading && !error && categories.length === 0 && !searched && (
            <p className="muted">{q || country || city ? "No categories match that search." : "No categories are available right now."}</p>
          )}
        </details>
        {user ? (
          <button className="btn secondary" type="button" onClick={() => logout()}>Sign out</button>
        ) : (
          <Link className="btn secondary" to="/signup">Join Bunny</Link>
        )}
      </section>
    </div>
  );
}
