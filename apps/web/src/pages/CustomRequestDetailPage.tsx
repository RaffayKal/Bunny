import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { NO_MINIMUM_HOURS_NOTE, contactInfoError, formatMoney, localeForCountry, locationLabel, type JobSummary, type OfferDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";
import { OfferInterestBanner } from "../components/OfferInterestBanner";
import { ContactInfoWarning } from "../components/ContactInfoWarning";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "../components/EditorialPhoto";
import { RoyalMember } from "../components/RoyalChrome";
import { DividerGem } from "../components/Ornaments";
import { useLiveReload } from "../lib/liveSync";

export function CustomRequestDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [request, setRequest] = useState<JobSummary | null>(null);
  const [offers, setOffers] = useState<OfferDto[]>([]);
  const [message, setMessage] = useState("");
  const [rateNote, setRateNote] = useState("");
  const [proposedAmount, setProposedAmount] = useState(0);
  const [error, setError] = useState("");

  async function load() {
    const data = await api<{ request: JobSummary; offers: OfferDto[] }>(`/api/custom-requests/${id}`);
    setRequest(data.request);
    setOffers(data.offers);
    setProposedAmount((current) => current || data.request.budgetAmount);
  }

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [id, user?.id]);

  useLiveReload(() => {
    void load().catch((err) => setError(err.message));
  });

  if (!request) return <p>{error || "Loading custom request…"}</p>;

  const isPoster = user?.id === request.poster.id;
  const myOffer = offers.find((offer) => offer.helper.id === user?.id);

  async function guarded(action: () => Promise<void>) {
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        navigate(withReturnTo("/membership", `/custom-requests/${id}`));
      }
      else if (err instanceof ApiError && err.code === "PAYMENT_METHOD_REQUIRED") navigate(withReturnTo("/wallet", `/custom-requests/${id}`));
      else setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  async function onOffer(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    if (!request) return;
    const blocked = contactInfoError(message, rateNote);
    if (blocked) {
      setError(blocked);
      return;
    }
    const requestId = request.id;
    await guarded(async () => {
      await api(`/api/custom-requests/${requestId}/offers`, {
        method: "POST",
        body: JSON.stringify({ message, proposedAmount: Number(proposedAmount), rateNote }),
      });
      setMessage("");
    });
  }

  return (
    <div className="stack royal-detail">
      <div className="royal-hero-photo card">
        <EditorialPhoto
          fallback={editorialForKind("job", request.category, request.title)}
          alt={editorialAltForKind("job", request.category, request.title)}
        />
      </div>
      <div className="card">
        <p className="muted"><Link to="/custom-requests">Custom Requests</Link></p>
        <div className="spread">
          <span className="badge">{request.categoryGroup || request.category}</span>
          <strong className="royal-price">
            {formatMoney(request.budgetAmount, request.currency, localeForCountry(request.country))}
            {request.budgetType === "hourly" ? "/hr" : " flat"}
          </strong>
        </div>
        <h1>{request.title}</h1>
        <p>{request.description}</p>
        <p className="muted">{NO_MINIMUM_HOURS_NOTE}{request.hours ? ` · ${request.hours} hour${request.hours === 1 ? "" : "s"}` : ""}</p>
        <p className="muted">
          {locationLabel(request)}
          {request.preferredDate ? ` · ${request.preferredDate}` : ""}
          {request.preferredTime ? ` ${request.preferredTime}` : ""}
        </p>
        <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
        <div className="royal-seller-card">
          <RoyalMember name={request.poster.name} />
          <p>Hirer <Link to={`/people/${request.poster.id}`}>{request.poster.name}</Link></p>
        </div>
        <p className="muted">Status: {request.status.replace("_", " ")}</p>
        {error && <div className="error">{error}</div>}
        {isPoster && user && (
          <OfferInterestBanner request={request} offers={offers} membershipActive={user.membershipActive} />
        )}
        {request.status !== "open" && (
          <p className="notice">
            This request is now a booking. <Link to={`/jobs/${request.id}`}>Open the booking</Link>
          </p>
        )}
        {isPoster && request.status === "open" && (
          <div className="row">
            <Link className="btn secondary" to={`/custom-requests/${request.id}/edit`}>Edit request</Link>
            <button
              className="btn danger"
              onClick={() => guarded(async () => {
                await api(`/api/custom-requests/${request.id}/cancel`, { method: "POST" });
                navigate("/custom-requests");
              })}
            >
              Cancel request
            </button>
          </div>
        )}
      </div>

      {isPoster && (
        <div className="card">
          <h2>Offers</h2>
          {offers.length === 0 && <p className="muted">No offers yet.</p>}
          {offers.map((offer) => (
            <div key={offer.id} className="card" style={{ marginTop: 12 }}>
              <div className="spread">
                <strong><Link to={`/helpers/${offer.helper.id}`}>{offer.helper.name}</Link></strong>
                <span>{formatMoney(offer.proposedAmount || request.budgetAmount, request.currency, localeForCountry(request.country))}</span>
              </div>
              <p>{offer.message}</p>
              {offer.rateNote ? <p className="muted">{offer.rateNote}</p> : null}
              <p className="muted">Status: {offer.status}</p>
              <p className="muted">
                {offer.helper.reliabilityPercent}% reliable · {offer.helper.completedJobsCount} jobs
                {offer.helper.avgResponseMinutes != null ? ` · ~${offer.helper.avgResponseMinutes} min reply` : ""}
                {offer.helper.topBunny ? " · Top Bunny" : ""}
              </p>
              {request.status === "open" && offer.status === "pending" && (
                <div className="row">
                  {user?.membershipActive ? (
                    <button
                      className="btn"
                      onClick={() => guarded(async () => {
                        const data = await api<{ job: JobSummary }>(`/api/custom-requests/${request.id}/offers/${offer.id}/accept`, { method: "POST" });
                        navigate(`/jobs/${data.job.id}`);
                      })}
                    >
                      Accept offer and hold payment
                    </button>
                  ) : (
                    <Link className="btn" to={withReturnTo("/membership", `/custom-requests/${request.id}`)}>
                      Activate membership ($0.99 USD/month + applicable taxes) to message and hire this helper
                    </Link>
                  )}
                  <button
                    className="btn secondary"
                    onClick={() => guarded(async () => {
                      await api(`/api/custom-requests/${request.id}/offers/${offer.id}/decline`, { method: "POST" });
                    })}
                  >
                    Decline
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!isPoster && request.status === "open" && (
        <form className="card" onSubmit={(e) => void onOffer(e)}>
          <h2>Send an offer</h2>
          {!user && <p className="notice">Sign in as an active-member helper to offer. <Link to="/login">Sign in</Link></p>}
          {user && !user.membershipActive && (
            <div className="notice">
              <p>You can tell the hirer you are available without a membership. Messaging and sending a custom offer require membership ($0.99 USD/month + applicable taxes).</p>
              <div className="row">
                <button
                  className="btn"
                  type="button"
                  onClick={() => guarded(async () => {
                    await api(`/api/custom-requests/${request.id}/available`, { method: "POST" });
                  })}
                >
                  I'm available for this job
                </button>
                <Link className="btn secondary" to="/membership">See membership</Link>
              </div>
            </div>
          )}
          {user && user.membershipActive && !user.offerServices && (
            <p className="notice">Turn on Offer Services in Account Settings before sending an offer. <Link to="/settings?offer=1">Open Account Settings</Link></p>
          )}
          {myOffer && <p className="notice">Your current offer: {myOffer.status} · {formatMoney(myOffer.proposedAmount || 0, request.currency)}</p>}
          {user?.membershipActive ? (
            <>
              <label className="field">Short note<textarea required minLength={8} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
              <ContactInfoWarning values={[message, rateNote]} />
              <label className="field">Proposed rate<input type="number" min={1} step="0.01" required value={proposedAmount} onChange={(e) => setProposedAmount(Number(e.target.value))} /></label>
              <label className="field">Rate note<input value={rateNote} onChange={(e) => setRateNote(e.target.value)} placeholder="Optional, e.g. includes travel" /></label>
              <button className="btn" type="submit">{myOffer ? "Update offer" : "Send offer"}</button>
            </>
          ) : null}
        </form>
      )}
    </div>
  );
}
