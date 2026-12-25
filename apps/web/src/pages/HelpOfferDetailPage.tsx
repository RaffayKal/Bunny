import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { formatMoney, localeForCountry, type HelpOfferDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function HelpOfferDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [offer, setOffer] = useState<HelpOfferDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    api<{ offer: HelpOfferDto }>(`/api/help-offers/${id}`)
      .then((data) => setOffer(data.offer))
      .catch((err) => setError(err.message));
  }, [id]);

  if (!offer) return <p>{error || "Loading help offer…"}</p>;
  const mine = user?.id === offer.helper.id;

  return (
    <div className="card stack">
      <p className="muted"><Link to="/custom-requests?mode=offer">Offer Help</Link></p>
      <div className="spread">
        <span className="badge">{offer.categoryGroup || offer.category}</span>
        <strong>
          {formatMoney(offer.rateAmount, offer.currency, localeForCountry(offer.country))}
          {offer.rateType === "hourly" ? "/hr" : " flat"}
        </strong>
      </div>
      <h1>{offer.title}</h1>
      <p>{offer.description}</p>
      <p className="muted">{offer.helper.name} · {[offer.city, offer.county, offer.country].filter(Boolean).join(", ")}</p>
      {error && <div className="error">{error}</div>}
      <div className="row">
        <Link className="btn" to={`/helpers/${offer.helper.id}`}>Hire {offer.helper.name}</Link>
        <Link className="btn secondary" to={`/people/${offer.helper.id}`}>View profile</Link>
        {mine && offer.status === "open" ? (
          <button
            className="btn danger"
            type="button"
            onClick={() => {
              void api(`/api/help-offers/${offer.id}/close`, { method: "POST" })
                .then(() => setOffer({ ...offer, status: "closed" }))
                .catch((err) => setError(err.message));
            }}
          >
            Close offer
          </button>
        ) : null}
      </div>
    </div>
  );
}
