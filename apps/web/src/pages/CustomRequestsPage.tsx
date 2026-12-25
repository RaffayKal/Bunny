import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type HelpOfferDto, type JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function CustomRequestsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const mode = params.get("mode") === "offer" ? "offer" : "request";
  const { items: alerts, dismiss, dismissAll } = useAvailabilityAlerts();
  const [requests, setRequests] = useState<JobSummary[]>([]);
  const [mine, setMine] = useState<JobSummary[]>([]);
  const [offers, setOffers] = useState<HelpOfferDto[]>([]);
  const [myOffers, setMyOffers] = useState<HelpOfferDto[]>([]);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [error, setError] = useState("");
  const openRequests = requests.filter((request) => request.poster.id !== user?.id);

  async function load(nextQ = q, nextCountry = country, nextCity = city) {
    const query = new URLSearchParams();
    if (nextQ) query.set("q", nextQ);
    if (nextCountry) query.set("country", nextCountry);
    if (nextCity) query.set("city", nextCity);
    const data = await api<{ requests: JobSummary[] }>(`/api/custom-requests?${query.toString()}`);
    setRequests(data.requests);
    const offerData = await api<{ offers: HelpOfferDto[] }>(`/api/help-offers?${query.toString()}`);
    setOffers(offerData.offers);
    if (user) {
      const mineData = await api<{ requests: JobSummary[] }>("/api/custom-requests/mine");
      setMine(mineData.requests);
      const mineOffers = await api<{ offers: HelpOfferDto[] }>("/api/help-offers/mine");
      setMyOffers(mineOffers.offers);
    } else {
      setMine([]);
      setMyOffers([]);
    }
  }

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [user?.id]);

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>Custom Requests</h1>
          <p className="muted">Request help for a one-off job, or post help you can offer so others can hire you.</p>
        </div>
        <div className="row">
          <Link className="btn" to="/custom-requests/new">Request Help</Link>
          <Link className="btn secondary" to="/help-offers/new">Offer Help</Link>
        </div>
      </div>
      <div className="dating-tabs" role="tablist" aria-label="Custom request modes">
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
        />
      ) : null}
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load().catch((err) => setError(err.message));
        }}
      >
        <input aria-label="Search custom requests" placeholder="Search custom requests" value={q} onChange={(e) => setQ(e.target.value)} />
        <CountrySelect value={country} onChange={setCountry} allowEmpty />
        <input aria-label="City, town, or region" placeholder="City, town, or region" value={city} onChange={(e) => setCity(e.target.value)} />
        <button className="btn" type="submit">Filter</button>
      </form>

      {mode === "offer" ? (
        <>
          {myOffers.length > 0 && (
            <section>
              <h2>My help offers</h2>
              <div className="grid jobs">
                {myOffers.map((offer) => (
                  <Link key={offer.id} className="card" to={`/help-offers/${offer.id}`}>
                    <div className="spread">
                      <span className="badge">{offer.categoryGroup || offer.category}</span>
                      <strong>{formatMoney(offer.rateAmount, offer.currency, localeForCountry(offer.country))}{offer.rateType === "hourly" ? "/hr" : " flat"}</strong>
                    </div>
                    <h3 style={{ marginTop: 12 }}>{offer.title}</h3>
                    <p className="muted">{[offer.city, offer.county].filter(Boolean).join(", ")}</p>
                    <p>{offer.description.slice(0, 110)}{offer.description.length > 110 ? "…" : ""}</p>
                    <span className="badge">{offer.status}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          <section>
            <h2>Help being offered</h2>
            <div className="grid jobs">
              {offers.map((offer) => (
                <Link key={offer.id} className="card" to={`/help-offers/${offer.id}`}>
                  <div className="spread">
                    <span className="badge">{offer.categoryGroup || offer.category}</span>
                    <strong>{formatMoney(offer.rateAmount, offer.currency, localeForCountry(offer.country))}{offer.rateType === "hourly" ? "/hr" : " flat"}</strong>
                  </div>
                  <h3 style={{ marginTop: 12 }}>{offer.title}</h3>
                  <p className="muted">{offer.helper.name} · {[offer.city, offer.county].filter(Boolean).join(", ")}</p>
                  <p>{offer.description.slice(0, 120)}{offer.description.length > 120 ? "…" : ""}</p>
                </Link>
              ))}
            </div>
            {offers.length === 0 && <p className="muted">No help offers yet. Post help offered so people nearby can hire you.</p>}
          </section>
        </>
      ) : (
        <>
      {mine.length > 0 && (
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
        </>
      )}
    </div>
  );
}
