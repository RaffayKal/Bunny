import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { setDocumentTitle } from "../lib/documentTitle";
import { CUSTOM_CATEGORY_NAME, formatMoney, localeForCountry, locationLabel, type CategorySummary, type CustomServiceListing, type HelperListing } from "@bunny/shared";
import { api } from "../lib/api";
import { CountrySelect } from "../components/CountrySelect";
import { HelperBadges } from "../components/HelperBadges";
import { LocationDiscoverControls } from "../components/LocationDiscoverControls";
import { DistancePill } from "../components/DistancePill";
import { useRoyalLocation } from "../lib/location";
import { appendGeoParams } from "../lib/geo";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

export function CategoryPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const [category, setCategory] = useState<CategorySummary | null>(null);
  const [missing, setMissing] = useState(false);
  const [helpers, setHelpers] = useState<HelperListing[]>([]);
  const [customServices, setCustomServices] = useState<CustomServiceListing[]>([]);
  const [country, setCountry] = useState(params.get("country") || "");
  const [city, setCity] = useState(params.get("city") || "");
  const [availableToday, setAvailableToday] = useState(params.get("availableToday") === "true");
  const [bringsOwnTools, setBringsOwnTools] = useState(params.get("bringsOwnTools") === "true");
  const [hasTruckVan, setHasTruckVan] = useState(params.get("hasTruckVan") === "true");
  const { latitude, longitude, radiusMiles } = useRoyalLocation();
  const loadSeqRef = useRef(0);

  async function load(
    nextCountry = country,
    nextCity = city,
    nextToday = availableToday,
    nextTools = bringsOwnTools,
    nextTruck = hasTruckVan,
  ) {
    if (!slug) return;
    const seq = ++loadSeqRef.current;
    const query = new URLSearchParams({ category: slug });
    if (nextCountry) query.set("country", nextCountry);
    if (nextCity) query.set("city", nextCity);
    if (nextToday) query.set("availableToday", "true");
    if (nextTools) query.set("bringsOwnTools", "true");
    if (nextTruck) query.set("hasTruckVan", "true");
    appendGeoParams(query, { latitude, longitude, radiusMiles });
    try {
      const data = await api<{ helpers: HelperListing[]; customServices: CustomServiceListing[]; category: CategorySummary | null }>(`/api/helpers?${query.toString()}`);
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setMissing(false);
      setCategory(data.category);
      setHelpers(
        data.helpers.filter((helper) =>
          helper.services.some((service) => !service.isCustom && service.category === data.category?.name),
        ),
      );
      setCustomServices(data.customServices || []);
    } catch {
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setMissing(true);
      setCategory(null);
      setHelpers([]);
      setCustomServices([]);
    }
  }

  useEffect(() => {
    void load();
  }, [slug, country, city, availableToday, bringsOwnTools, hasTruckVan, latitude, longitude, radiusMiles]);

  useLiveReload(() => {
    void load();
  });

  useEffect(() => {
    setDocumentTitle(category?.name ? `${category.name} — Bunny` : "Category — Bunny");
  }, [category?.name]);

  if (missing) return <p>Category not found.</p>;
  if (!category) return <p>Loading category…</p>;

  return (
    <div className="stack">
      <div>
        <p className="muted"><Link to="/">All categories</Link></p>
        <h1>{category.icon} {category.name}</h1>
        <p className="muted">{category.description}</p>
      </div>
      {category.name === CUSTOM_CATEGORY_NAME && (
        <div className="card">
          <div className="spread">
            <div>
              <h2>Custom job requests</h2>
              <p className="muted">Post a one-off job, or browse open custom requests and send an offer. Dating stays on its own social tab.</p>
            </div>
            <div className="row">
              <Link className="btn" to="/custom-requests/new">Post Custom Job</Link>
              <Link className="btn secondary" to="/custom-requests">Browse Custom Requests</Link>
            </div>
          </div>
        </div>
      )}
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const next = new URLSearchParams();
          if (country) next.set("country", country);
          if (city) next.set("city", city);
          if (availableToday) next.set("availableToday", "true");
          if (bringsOwnTools) next.set("bringsOwnTools", "true");
          if (hasTruckVan) next.set("hasTruckVan", "true");
          setParams(next);
          void load(country, city, availableToday, bringsOwnTools, hasTruckVan);
        }}
      >
        <CountrySelect value={country} onChange={setCountry} allowEmpty />
        <input aria-label="City, town, or region" placeholder="City, town, or region" value={city} onChange={(e) => setCity(e.target.value)} />
        <label className="row"><input type="checkbox" checked={availableToday} onChange={(e) => setAvailableToday(e.target.checked)} /> Available Today</label>
        <label className="row"><input type="checkbox" checked={bringsOwnTools} onChange={(e) => setBringsOwnTools(e.target.checked)} /> Brings own tools</label>
        <label className="row"><input type="checkbox" checked={hasTruckVan} onChange={(e) => setHasTruckVan(e.target.checked)} /> Has truck/van</label>
        <button className="btn" type="submit">Filter</button>
      </form>
      <LocationDiscoverControls />
      <div className="grid jobs">
        {helpers.map((helper) => {
          const service = helper.matchedService;
          return (
            <div key={helper.id} className="card helper-card">
              <div className="helper-card-head">
                <span className="helper-avatar" aria-hidden="true">{helper.name.slice(0, 1)}</span>
                <div>
                  <div className="spread">
                    <strong>{helper.name}</strong>
                    {helper.verifiedBadge ? <span className="badge verified">Verified</span> : null}
                  </div>
                  <p className="muted">{locationLabel(helper)}</p>
                  <DistancePill miles={helper.distanceMiles} />
                </div>
              </div>
              <div className="trust-pills">
                <span className="badge">{helper.averageRating ? `${helper.averageRating}★` : "New"}</span>
                <span className="badge">{helper.reliabilityPercent}% reliable</span>
                {helper.avgResponseMinutes != null ? <span className="badge">~{helper.avgResponseMinutes} min reply</span> : null}
                {helper.availableToday ? <span className="badge trust">Available today</span> : null}
                {helper.bringsOwnTools ? <span className="badge">Brings own tools</span> : null}
                {helper.hasTruckVan ? <span className="badge">Has truck/van</span> : null}
              </div>
              <HelperBadges helper={helper} />
              {service && (
                <p className="job-price">
                  From {formatMoney(service.rateAmount, service.currency, localeForCountry(helper.country))}
                  {service.rateType === "hourly" ? "/hr" : " flat"}
                </p>
              )}
              <p>{helper.serviceExperience || helper.bio}</p>
              <p className="muted">{helper.availability || "Availability on request"}</p>
              <Link
                className="btn"
                to={`/helpers/${helper.id}?category=${category.slug}${service?.isCustom ? `&service=${service.id}` : ""}`}
              >
                Book Helper
              </Link>
            </div>
          );
        })}
      </div>
      {customServices.length > 0 && (
        <section>
          <h2>Custom services</h2>
          <div className="grid jobs">
            {customServices.map((service) => (
              <div key={service.id} className="card">
                <div className="spread">
                  <strong>{service.title}</strong>
                  <span className="badge">{service.categoryGroup}</span>
                </div>
                <p className="muted">{service.helper.name} · {locationLabel(service.helper)}</p>
                <DistancePill miles={service.distanceMiles} />
                <HelperBadges helper={service.helper} />
                <p>{service.description}</p>
                <p>
                  {formatMoney(service.rateAmount, service.currency, localeForCountry(service.helper.country))}
                  {service.rateType === "hourly" ? "/hr" : " flat"}
                </p>
                <Link className="btn" to={`/helpers/${service.helper.id}?service=${service.id}&category=${category.slug}`}>Book Helper</Link>
              </div>
            ))}
          </div>
        </section>
      )}
      {helpers.length === 0 && customServices.length === 0 && <p className="muted">No helpers in this category match those filters.</p>}
    </div>
  );
}
