import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { AvailabilityAlerts, useAvailabilityAlerts } from "../components/AvailabilityAlerts";

export function CustomRequestsPage() {
  const { user } = useAuth();
  const { items: alerts } = useAvailabilityAlerts();
  const [requests, setRequests] = useState<JobSummary[]>([]);
  const [mine, setMine] = useState<JobSummary[]>([]);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [error, setError] = useState("");
  const openRequests = requests.filter((request) => request.poster.id !== user?.id);

  async function load(nextQ = q, nextCountry = country, nextCity = city) {
    const params = new URLSearchParams();
    if (nextQ) params.set("q", nextQ);
    if (nextCountry) params.set("country", nextCountry);
    if (nextCity) params.set("city", nextCity);
    const data = await api<{ requests: JobSummary[] }>(`/api/custom-requests?${params.toString()}`);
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
  }, [user?.id]);

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>Custom Requests</h1>
          <p className="muted">Hirers post one-off jobs, including strictly non-sexual social meetups and legitimate massage or wellness. Adult, erotic, or sexual services are not allowed. Helpers browse open requests and send an offer.</p>
        </div>
        <Link className="btn" to="/custom-requests/new">Post Custom Job</Link>
      </div>
      {error && <div className="error">{error}</div>}
      {user ? <AvailabilityAlerts items={alerts.filter((item) => item.type === "offer")} membershipActive={user.membershipActive} /> : null}
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load().catch((err) => setError(err.message));
        }}
      >
        <input placeholder="Search custom requests" value={q} onChange={(e) => setQ(e.target.value)} />
        <CountrySelect value={country} onChange={setCountry} allowEmpty />
        <input placeholder="City, town, or region" value={city} onChange={(e) => setCity(e.target.value)} />
        <button className="btn" type="submit">Filter</button>
      </form>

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
    </div>
  );
}
