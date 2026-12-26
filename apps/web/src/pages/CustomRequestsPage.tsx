import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type CustomServiceListing, type JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function CustomRequestsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const mode = params.get("mode") === "offer" ? "offer" : "request";
  const { items: alerts, error: alertError, dismiss, dismissAll } = useAvailabilityAlerts();
  const [requests, setRequests] = useState<JobSummary[]>([]);
  const [mine, setMine] = useState<JobSummary[]>([]);
  const [helpOffers, setHelpOffers] = useState<CustomServiceListing[]>([]);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [sort, setSort] = useState("newest");
  const [error, setError] = useState("");
  const openRequests = requests.filter((request) => request.poster.id !== user?.id);

  async function load(nextQ = q, nextCountry = country, nextCity = city) {
    const query = new URLSearchParams();
    if (nextQ) query.set("q", nextQ);
    if (nextCountry) query.set("country", nextCountry);
    if (nextCity) query.set("city", nextCity);
    if (sort) query.set("sort", sort);
    if (mode === "offer") {
      const data = await api<{ offers: CustomServiceListing[] }>(`/api/custom-requests/help-offers?${query.toString()}`);
      setHelpOffers(data.offers);
      return;
    }
    const data = await api<{ requests: JobSummary[] }>(`/api/custom-requests?${query.toString()}`);
    setRequests(data.requests);
    if (user) {
      const mineData = await api<{ requests: JobSummary[] }>("/api/custom-requests/mine");
      setMine(mineData.requests);
    } else {
      setMine([]);
    }
  }

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [user?.id, mode]);

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>Custom Requests</h1>
          <p className="muted">Request help for a one-off job, or offer help so people can browse and hire you. Posting is free. $0 lead fees, $0 hidden checkout fees, and no minimum hours. You pick who to talk to.</p>
        </div>
        {mode === "offer" ? (
          <Link className="btn" to="/custom-requests/offer">Offer Help</Link>
        ) : (
          <Link className="btn" to="/custom-requests/new">Request Help</Link>
        )}
      </div>
      <div className="mode-switch" role="tablist" aria-label="Custom request mode">
        <button type="button" className={mode === "request" ? "active" : ""} onClick={() => setParams({})}>Request Help</button>
        <button type="button" className={mode === "offer" ? "active" : ""} onClick={() => setParams({ mode: "offer" })}>Offer Help</button>
      </div>
      {error && <div className="error">{error}</div>}
      {user ? (
        <AvailabilityAlerts
          items={alerts.filter((item) => item.type === "offer")}
          membershipActive={user.membershipActive}
          onDismiss={(id) => void dismiss(id)}
          onDismissAll={() => void dismissAll()}
          error={alertError}
        />
      ) : null}
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load().catch((err) => setError(err.message));
        }}
      >
        <input aria-label="Search custom requests" placeholder={mode === "offer" ? "Search help offers" : "Search custom requests"} value={q} onChange={(e) => setQ(e.target.value)} />
        <CountrySelect value={country} onChange={setCountry} allowEmpty />
        <input aria-label="City, town, or region" placeholder="City, town, or region" value={city} onChange={(e) => setCity(e.target.value)} />
        {mode === "request" ? (
          <select aria-label="Sort requests" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest</option>
            <option value="highest_budget">Highest budget</option>
            <option value="lowest_budget">Lowest budget</option>
          </select>
        ) : null}
        <button className="btn" type="submit">Filter</button>
      </form>

      {mode === "request" && mine.length > 0 && (
        <section>
          <h2>My custom requests</h2>
          <div className="grid jobs">
            {mine.map((request) => (
              <Link key={request.id} className="card" to={request.status === "open" ? `/custom-requests/${request.id}` : `/jobs/${request.id}`}>
                <div className="spread">
                  <span className="badge">{request.categoryGroup || request.category}</span>
                  <strong>{formatMoney(request.budgetAmount, request.currency, localeForCountry(request.country))}{request.budgetType === "hourly" ? "/hr" : " flat"}</strong>
                </div>
                <h3 style={{ marginTop: 12 }}>{request.title}</h3>
                <p className="muted">{locationLabel(request)}</p>
                <p>{request.description.slice(0, 110)}{request.description.length > 110 ? "…" : ""}</p>
                <span className="badge">{request.status.replace("_", " ")}</span>
                {request.offerCount > 0 ? <span className="badge warn">{request.offerCount} {request.offerCount === 1 ? "helper available" : "helpers available"}</span> : null}
              </Link>
            ))}
          </div>
        </section>
      )}

      {mode === "request" ? (
        <section>
          <h2>Open requests</h2>
          <div className="grid jobs">
            {openRequests.map((request) => (
              <Link key={request.id} className="card" to={`/custom-requests/${request.id}`}>
                <div className="spread">
                  <span className="badge">{request.categoryGroup || request.category}</span>
                  <strong>{formatMoney(request.budgetAmount, request.currency, localeForCountry(request.country))}{request.budgetType === "hourly" ? "/hr" : " flat"}</strong>
                </div>
                <h3 style={{ marginTop: 12 }}>{request.title}</h3>
                <p className="muted">{request.poster.name} · {locationLabel(request)}</p>
                <p>{request.description.slice(0, 120)}{request.description.length > 120 ? "…" : ""}</p>
                <div className="row">
                  <span className="badge">{request.offerCount} {request.offerCount === 1 ? "offer" : "offers"}</span>
                  {request.preferredDate ? <span className="muted">{request.preferredDate}{request.preferredTime ? ` ${request.preferredTime}` : ""}</span> : null}
                </div>
              </Link>
            ))}
          </div>
          {openRequests.length === 0 && <p className="muted">No open custom requests match those filters.</p>}
        </section>
      ) : (
        <section>
          <h2>Help being offered</h2>
          <div className="grid jobs">
            {helpOffers.map((offer) => (
              <article key={offer.id} className="card">
                <div className="spread">
                  <strong>{offer.title}</strong>
                  <span className="badge">{offer.categoryGroup}</span>
                </div>
                <p className="muted">{offer.helper.name} · {locationLabel(offer.helper)}</p>
                <p>{offer.description}</p>
                <p>
                  {formatMoney(offer.rateAmount, offer.currency, localeForCountry(offer.helper.country))}
                  {offer.rateType === "hourly" ? "/hr" : " flat"}
                </p>
                <div className="row">
                  <Link className="btn" to={`/helpers/${offer.helper.id}?service=${offer.id}&category=other`}>Hire</Link>
                  <Link className="btn secondary" to={`/people/${offer.helper.id}`}>Message</Link>
                </div>
              </article>
            ))}
          </div>
          {helpOffers.length === 0 && <p className="muted">No help offers match those filters yet.</p>}
        </section>
      )}
    </div>
  );
}
