import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CATEGORY_GROUPS, formatMoney, localeForCountry, locationLabel, type CategorySummary, type CustomServiceListing } from "@bunny/shared";
import { api } from "../lib/api";
import { useMembershipPrice } from "../lib/membershipPrice";
import { CountrySelect } from "../components/CountrySelect";

type CategoryCacheEntry = {
  categories: CategorySummary[];
  customServices: CustomServiceListing[];
};

const categoryCache = new Map<string, CategoryCacheEntry>();

function categoryCacheKey(q: string, country: string, city: string) {
  return `${q}\0${country}\0${city}`;
}

function readCategoryCache(q: string, country: string, city: string) {
  return categoryCache.get(categoryCacheKey(q, country, city)) || null;
}

export function HomePage() {
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const cached = readCategoryCache(q, country, city);
  const [categories, setCategories] = useState<CategorySummary[]>(cached?.categories || []);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>(cached?.customServices || []);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState("");
  const { priceMo } = useMembershipPrice();
  const requestIdRef = useRef(0);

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

    const params = new URLSearchParams();
    if (nextQ) params.set("q", nextQ);
    if (nextCountry) params.set("country", nextCountry);
    if (nextCity) params.set("city", nextCity);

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

  useEffect(() => {
    void load(q, country, city);
    return () => {
      requestIdRef.current += 1;
    };
  }, [q, country, city]);

  const grouped = useMemo(() => {
    const groups = [...new Set([...CATEGORY_GROUPS, ...categories.map((category) => category.group)])];
    return groups
      .map((group) => ({
        group,
        categories: categories.filter((category) => category.group === group),
      }))
      .filter((entry) => entry.categories.length > 0);
  }, [categories]);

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
        <form
          className="pill-search"
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
        >
          <input
            aria-label="Search categories or custom services"
            placeholder="Search categories or services"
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
          <button className="pill-search-btn" type="submit" aria-label="Search">⌕</button>
        </form>
      </section>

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

      {(q || customServices.length > 0) && (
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
      {!loading && !error && categories.length === 0 && (
        <p className="muted">{q || country || city ? "No categories match that search." : "No categories are available right now."}</p>
      )}
    </div>
  );
}
