import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CATEGORY_GROUPS, formatMoney, localeForCountry, locationLabel, type CategorySummary, type CustomServiceListing } from "@bunny/shared";
import { api } from "../lib/api";
import { useMembershipPrice } from "../lib/membershipPrice";
import { CountrySelect } from "../components/CountrySelect";
import { useAuth } from "../lib/auth";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function HomePage() {
  const { user } = useAuth();
  const { items: alerts } = useAvailabilityAlerts();
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>([]);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const { priceMoWithTax } = useMembershipPrice();

  async function load() {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (country) params.set("country", country);
    if (city) params.set("city", city);
    const data = await api<{ categories: CategorySummary[]; customServices: CustomServiceListing[] }>(`/api/categories?${params.toString()}`);
    setCategories(data.categories);
    setCustomServices(data.customServices || []);
  }

  useEffect(() => {
    void load();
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
    <div className="stack">
      {user ? <AvailabilityAlerts items={alerts} membershipActive={user.membershipActive} /> : null}
      <section className="hero">
        <div>
          <p className="badge gold">Worldwide helpers, {priceMoWithTax}</p>
          <h1>Need someone?</h1>
          <p className="hero-free-posting" style={{ fontWeight: 700, fontSize: 18 }}>
            Join and post jobs, services, or a Dating profile for free. A Bunny membership ($0.99/mo + applicable tax) unlocks messaging, sending or accepting offers, and hiring.
          </p>
          <p className="hero-subhead">Local jobs, helpers, and Dating.</p>
          <p>
            Book nearby help for everyday jobs, or meet local people on Dating.
            Compare rates in local currency and keep everything in-app.
            Protected Payment: payment held until you approve after arrival PIN, proof photos, and hirer sign-off.
          </p>
          <div className="row" style={{ marginTop: 16 }}>
            <Link className="btn" to="/dating">Open Dating</Link>
            <a className="btn secondary" href="#categories">Browse categories</a>
          </div>
        </div>
        <div className="hero-card">
          <h3>How Bunny works</h3>
          <p>1. Choose a category, including Dating, and filter by country or city.</p>
          <p>2. Book a helper or like a Dating profile. Messaging uses membership.</p>
          <p>3. For jobs, the helper checks in with a PIN, uploads proof, then you sign off to release payout.</p>
        </div>
      </section>

      <section className="card">
        <div className="spread">
          <div>
            <h2>Marketplace</h2>
            <p className="muted">Buy and sell locally with photo listings. $0 listing fees, $0 seller commissions, and $0 paid boosts. Every item needs at least 3 photos.</p>
          </div>
          <div className="row">
            <Link className="btn" to="/marketplace">Browse Marketplace</Link>
            <Link className="btn secondary" to="/marketplace/sell">Sell an Item</Link>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="spread">
          <div>
            <h2>Custom job requests</h2>
            <p className="muted">Need help that is not a listed category? Post a custom job, including a dating meetup, or browse open requests and send an offer.</p>
          </div>
          <div className="row">
            <Link className="btn" to="/custom-requests/new">Post Custom Job</Link>
            <Link className="btn secondary" to="/job-board">Job Board</Link>
            <Link className="btn secondary" to="/custom-requests">Custom Requests</Link>
          </div>
        </div>
      </section>

      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <input placeholder="Search categories or custom services" value={q} onChange={(e) => setQ(e.target.value)} />
        <CountrySelect value={country} onChange={setCountry} allowEmpty />
        <input placeholder="City, town, or region" value={city} onChange={(e) => setCity(e.target.value)} />
        <button className="btn" type="submit">Filter helpers</button>
      </form>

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

      <div id="categories" />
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
                  ) : category.helperCount === 0 ? (
                    <span className="badge">Post a request</span>
                  ) : null}
                </div>
                <h3 style={{ marginTop: 12 }}>{category.name}</h3>
                <p className="muted">{category.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {categories.length === 0 && <p className="muted">No categories match that search.</p>}
    </div>
  );
}
