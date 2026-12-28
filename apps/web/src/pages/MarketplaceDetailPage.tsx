import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  MARKETPLACE_CONDITION_LABELS,
  MARKETPLACE_FULFILLMENT_LABELS,
  MARKETPLACE_REPORT_REASONS,
  MARKETPLACE_REPORT_REASON_LABELS,
  marketplaceContentError,
  formatMarketplacePrice,
  marketplaceListedRecently,
  type MarketplaceListingDto,
  type MarketplaceMeetupDto,
  type MarketplaceMessageDto,
  type MarketplaceOfferDto,
  type MarketplaceOrderDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { MARKETPLACE_OFFER_AMOUNT_ERROR, marketplaceOfferAmountCents } from "../lib/marketplaceOffer";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "../components/EditorialPhoto";
import { RoyalHeartSave, RoyalMember } from "../components/RoyalChrome";
import { DividerGem } from "../components/Ornaments";
import { MarketplaceSafetyCallout } from "../components/MarketplaceSafetyCallout";
import { MarketplaceSellerTrust } from "../components/MarketplaceSellerTrust";
import { withReturnTo } from "../lib/drafts";
import { useLiveReload } from "../lib/liveSync";

export function MarketplaceDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [listing, setListing] = useState<MarketplaceListingDto | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [offers, setOffers] = useState<MarketplaceOfferDto[]>([]);
  const [messages, setMessages] = useState<MarketplaceMessageDto[]>([]);
  const [offerAmount, setOfferAmount] = useState("");
  const [offerMessage, setOfferMessage] = useState("");
  const [offerError, setOfferError] = useState("");
  const [offerNotice, setOfferNotice] = useState("");
  const [chat, setChat] = useState("");
  const [pin, setPin] = useState("");
  const [orderPin, setOrderPin] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [carrier, setCarrier] = useState("");
  const [disputeDetails, setDisputeDetails] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reportReason, setReportReason] = useState<(typeof MARKETPLACE_REPORT_REASONS)[number]>("suspected_scam");
  const [reportDetails, setReportDetails] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    if (!id) return;
    const data = await api<{ listing: MarketplaceListingDto }>(`/api/marketplace/listings/${id}`);
    setListing(data.listing);
    setOfferAmount(String((data.listing.priceCents / 100) || 0));
    if (user?.membershipActive) {
      const [offerData, messageData] = await Promise.all([
        api<{ offers: MarketplaceOfferDto[] }>(`/api/marketplace/listings/${id}/offers`).catch(() => ({ offers: [] })),
        api<{ messages: MarketplaceMessageDto[] }>(`/api/marketplace/listings/${id}/messages`).catch(() => ({ messages: [] })),
      ]);
      setOffers(offerData.offers);
      setMessages(messageData.messages);
    }
  }

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Listing not found"));
  }, [id, user?.id, user?.membershipActive]);

  useLiveReload(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Listing not found"));
  });

  if (!listing) return <div className="card">{error || "Loading listing…"}</div>;

  const currentListing = listing;
  const photos = currentListing.photos;
  const current = photos[photoIndex] || currentListing.coverPhoto;
  const isSeller = user?.id === currentListing.seller.id;
  const meetup = currentListing.meetup || null;
  const order = currentListing.order || null;
  const isBuyer = Boolean(user && meetup && meetup.buyerId === user.id);
  const isOrderBuyer = Boolean(user && order && order.buyerId === user.id);
  const isOrderSeller = Boolean(user && order && order.sellerId === user.id);

  function requireMember() {
    if (!user) {
      navigate("/login");
      return false;
    }
    if (!user.membershipActive) {
      navigate(withReturnTo("/membership", `/marketplace/${currentListing.id}`));
      return false;
    }
    return true;
  }

  async function sendOffer(event: FormEvent) {
    event.preventDefault();
    if (!requireMember()) return;
    const blocked = marketplaceContentError(offerMessage);
    if (blocked) {
      setOfferError(blocked);
      setOfferNotice("");
      return;
    }
    const amountCents = marketplaceOfferAmountCents(offerAmount);
    if (amountCents == null) {
      setOfferError(MARKETPLACE_OFFER_AMOUNT_ERROR);
      setOfferNotice("");
      return;
    }
    setOfferError("");
    setOfferNotice("");
    setError("");
    try {
      await api(`/api/marketplace/listings/${currentListing.id}/offers`, {
        method: "POST",
        body: JSON.stringify({ amountCents, message: offerMessage }),
      });
      setOfferNotice("Offer sent.");
      setNotice("Offer sent.");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate("/membership");
      else setOfferError(err instanceof Error ? err.message : "Could not send offer");
    }
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!requireMember()) return;
    const blocked = marketplaceContentError(chat);
    if (blocked) {
      setError(blocked);
      return;
    }
    const recipientId = isSeller ? messages.find((message) => message.sender.id !== user?.id)?.sender.id : currentListing.seller.id;
    try {
      await api(`/api/marketplace/listings/${currentListing.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: chat, recipientId }),
      });
      setChat("");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate("/membership");
      else setError(err instanceof Error ? err.message : "Could not send message");
    }
  }

  async function reserveMeetup() {
    if (!requireMember()) return;
    setError("");
    try {
      await api<{ meetup: MarketplaceMeetupDto }>(`/api/marketplace/listings/${currentListing.id}/reserve`, { method: "POST" });
      setNotice("Meetup reserved. Pay in person after inspecting the item, then share your 4-digit handoff PIN.");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate("/membership");
      else setError(err instanceof Error ? err.message : "Could not reserve this meetup");
    }
  }

  return (
    <div className="stack marketplace-detail">
      <div className="spread">
        <Link to="/marketplace">← Marketplace</Link>
        <RoyalHeartSave
          saved={listing.saved}
          label={listing.saved ? "Unsave item" : "Save item"}
          onClick={() => {
            if (!user) {
              navigate("/login");
              return;
            }
            setError("");
            void api<{ listing: MarketplaceListingDto }>(`/api/marketplace/listings/${listing.id}/save`, {
              method: listing.saved ? "DELETE" : "POST",
            })
              .then((data) => setListing(data.listing))
              .catch((err) => setError(err instanceof Error ? err.message : "Could not update saved listing"));
          }}
        />
      </div>

      <section className="marketplace-gallery card royal-hero-photo">
        {current ? (
          <EditorialPhoto
            src={current.url}
            fallback={editorialForKind("listing", listing.category, listing.title)}
            alt={listing.title}
            fallbackAlt={editorialAltForKind("listing", listing.category, listing.title)}
          />
        ) : (
          <EditorialPhoto
            fallback={editorialForKind("listing", listing.category, listing.title)}
            alt={editorialAltForKind("listing", listing.category, listing.title)}
          />
        )}
        <div className="marketplace-gallery-nav">
          <button type="button" className="btn secondary" onClick={() => setPhotoIndex((index) => (index - 1 + photos.length) % Math.max(photos.length, 1))}>Prev</button>
          <span className="muted">{photos.length ? `${photoIndex + 1} / ${photos.length}` : "No photos"}</span>
          <button type="button" className="btn secondary" onClick={() => setPhotoIndex((index) => (index + 1) % Math.max(photos.length, 1))}>Next</button>
        </div>
        <div className="marketplace-thumbs">
          {photos.map((photo, index) => (
            <button key={photo.id} type="button" className={index === photoIndex ? "active" : ""} onClick={() => setPhotoIndex(index)}>
              <EditorialPhoto
                src={photo.url}
                fallback={editorialForKind("listing", listing.category, listing.title)}
                alt={`${listing.title} photo ${index + 1}`}
                fallbackAlt={editorialAltForKind("listing", listing.category, listing.title)}
              />
            </button>
          ))}
        </div>
      </section>

      <section className="card stack">
        <div className="spread">
          <h1>{listing.title}</h1>
          <span className="marketplace-price">{formatMarketplacePrice(listing.priceCents)}</span>
        </div>
        <div className="row">
          <span className="badge">{MARKETPLACE_CONDITION_LABELS[listing.condition as keyof typeof MARKETPLACE_CONDITION_LABELS] || listing.condition}</span>
          <span className="badge">{listing.category}</span>
          <span className="badge">{MARKETPLACE_FULFILLMENT_LABELS[listing.fulfillment as keyof typeof MARKETPLACE_FULFILLMENT_LABELS] || listing.fulfillment}</span>
          {listing.negotiable ? <span className="badge">OBO</span> : null}
          <span className="badge">{listing.status}</span>
        </div>
        <p>{listing.description}</p>
        {listing.sellerNote ? <p className="muted">{listing.sellerNote}</p> : null}
        <p className="muted">{[listing.city, listing.county, listing.state, listing.country].filter(Boolean).join(" · ")}</p>
        <p className="muted">{marketplaceListedRecently(listing.createdAt)}</p>
        <MarketplaceSafetyCallout />
        <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
        <div className="royal-seller-card">
          <RoyalMember name={listing.seller.name} />
          <p>Seller: <Link to={`/people/${listing.seller.id}`}>{listing.seller.name}</Link> · {listing.seller.city}</p>
          <MarketplaceSellerTrust seller={listing.seller} />
        </div>
      </section>

      {error ? <div className="error">{error}</div> : null}
      {notice ? <div className="notice">{notice}</div> : null}

      <section className="card stack">
        <h2>In-person meetup</h2>
        <p className="muted">Bunny does not collect item payments. Inspect the item, pay in person, then verify the handoff with the 4-digit PIN.</p>
        {!meetup && !order && !isSeller && listing.status === "active" ? (
          <div className="row">
            <button className="btn" type="button" onClick={() => void reserveMeetup()}>Reserve in-person meetup</button>
            <button
              className="btn secondary"
              type="button"
              onClick={() => {
                if (!requireMember()) return;
                setError("");
                void api<{ order: MarketplaceOrderDto }>(`/api/marketplace/listings/${currentListing.id}/buy-protected`, {
                  method: "POST",
                  body: JSON.stringify({ fulfillment: listing.fulfillment === "pickup" ? "pickup" : listing.fulfillment === "shipping" ? "shipping" : "shipping" }),
                })
                  .then(() => {
                    setNotice("Bunny Protection is holding the payment until delivery or verified handoff. Seller fee is $0.");
                    return load();
                  })
                  .catch((err) => {
                    if (err instanceof ApiError && err.code === "PAYMENT_METHOD_REQUIRED") navigate(withReturnTo("/wallet", `/marketplace/${currentListing.id}`));
                    else if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate("/membership");
                    else setError(err instanceof Error ? err.message : "Could not start Bunny Protection");
                  });
              }}
            >
              Buy with Bunny Protection
            </button>
          </div>
        ) : null}
        {meetup?.status === "reserved" && isBuyer && meetup.handoffPin ? (
          <div>
            <p>In-person handoff PIN</p>
            <div className="pin">{meetup.handoffPin}</div>
            <p className="muted">Share this 4-digit PIN with the seller only after you inspect the item and pay in person.</p>
          </div>
        ) : null}
        {meetup?.status === "reserved" && isSeller ? (
          <form
            className="row"
            onSubmit={(event) => {
              event.preventDefault();
              setError("");
              void api(`/api/marketplace/meetups/${meetup.id}/handoff`, {
                method: "POST",
                body: JSON.stringify({ pin }),
              })
                .then(() => {
                  setNotice("Verified in-person handoff. This item is marked sold.");
                  setPin("");
                  return load();
                })
                .catch((err) => setError(err instanceof Error ? err.message : "Could not verify that PIN"));
            }}
          >
            <input value={pin} onChange={(event) => setPin(event.target.value)} placeholder="Enter 4-digit PIN" maxLength={4} inputMode="numeric" />
            <button className="btn" type="submit">Verify handoff PIN</button>
          </form>
        ) : null}
        {meetup?.status === "reserved" && (isBuyer || isSeller) ? (
          <button
            className="btn secondary"
            type="button"
            onClick={() => {
              setError("");
              void api(`/api/marketplace/meetups/${meetup.id}/cancel`, { method: "POST" })
                .then(() => load())
                .catch((err) => setError(err instanceof Error ? err.message : "Could not cancel this meetup"));
            }}
          >
            Cancel meetup
          </button>
        ) : null}
        {meetup?.status === "completed" ? (
          <p className="notice">Verified in-person handoff{meetup.handedOffAt ? ` on ${new Date(meetup.handedOffAt).toLocaleString()}` : ""}.</p>
        ) : null}
        {meetup?.status === "completed" && (isBuyer || isSeller) ? (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              setError("");
              void api(`/api/marketplace/meetups/${meetup.id}/reviews`, {
                method: "POST",
                body: JSON.stringify({ rating, comment }),
              })
                .then(() => {
                  setNotice("Review saved.");
                  return load();
                })
                .catch((err) => setError(err instanceof Error ? err.message : "Could not save review"));
            }}
          >
            <h3>Leave a verified review</h3>
            <label className="field">Rating
              <select value={rating} onChange={(event) => setRating(Number(event.target.value))}>
                {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}
              </select>
            </label>
            <label className="field">Comment<textarea value={comment} onChange={(event) => setComment(event.target.value)} /></label>
            <button className="btn" type="submit">Submit review</button>
          </form>
        ) : null}
        {(listing.reviews || []).map((review) => (
          <p key={review.id}><span className="stars">{"★".repeat(review.rating)}</span> {review.reviewer.name}: {review.comment}</p>
        ))}
      </section>

      {order ? (
        <section className="card stack">
          <h2>Bunny Protection</h2>
          <p className="notice">Protected Payment: {order.payment?.status.replaceAll("_", " ") || order.status} · $0 seller fee</p>
          <p className="muted">Funds stay held until the buyer confirms receipt, or until the sign-off window ends with no open dispute.</p>
          {isOrderSeller && user?.payoutAccountStatus !== "active" ? (
            <p className="notice">Set up payouts in Wallet before a released Marketplace payment can be sent. Held payouts release automatically once payouts are enabled. <Link to="/wallet">Open Wallet</Link></p>
          ) : null}
          {isOrderBuyer && order.handoffPin && order.status === "funded" ? (
            <div>
              <p>Protected handoff PIN</p>
              <div className="pin">{order.handoffPin}</div>
              <p className="muted">Share this PIN only after you inspect the item. Payment stays held until you confirm receipt.</p>
            </div>
          ) : null}
          {isOrderSeller && order.status === "funded" && order.fulfillment !== "shipping" ? (
            <form
              className="row"
              onSubmit={(event) => {
                event.preventDefault();
                setError("");
                void api(`/api/marketplace/orders/${order.id}/handoff`, { method: "POST", body: JSON.stringify({ pin: orderPin }) })
                  .then(() => load())
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not verify that PIN"));
              }}
            >
              <input value={orderPin} onChange={(event) => setOrderPin(event.target.value)} placeholder="Enter 4-digit PIN" maxLength={4} />
              <button className="btn" type="submit">Verify protected handoff</button>
            </form>
          ) : null}
          {isOrderSeller && order.status === "funded" && order.fulfillment !== "pickup" ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                setError("");
                void api(`/api/marketplace/orders/${order.id}/ship`, {
                  method: "POST",
                  body: JSON.stringify({ trackingNumber, carrier }),
                })
                  .then(() => load())
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not save tracking"));
              }}
            >
              <label className="field">Carrier<input value={carrier} onChange={(event) => setCarrier(event.target.value)} /></label>
              <label className="field">Tracking number<input value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} required /></label>
              <button className="btn" type="submit">Mark shipped</button>
            </form>
          ) : null}
          {order.trackingNumber ? <p>Tracking: {order.carrier ? `${order.carrier} · ` : ""}{order.trackingNumber}</p> : null}
          {(isOrderBuyer || isOrderSeller) && order.status === "shipped" ? (
            <button
              className="btn secondary"
              type="button"
              onClick={() => {
                setError("");
                void api(`/api/marketplace/orders/${order.id}/delivered`, { method: "POST" })
                  .then(() => load())
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not mark delivered"));
              }}
            >
              Mark delivered
            </button>
          ) : null}
          {order.status === "awaiting_signoff" && order.signOffDeadline ? (
            <p className="notice">Buyer sign-off window ends {new Date(order.signOffDeadline).toLocaleString()}.</p>
          ) : null}
          {isOrderBuyer && order.status === "awaiting_signoff" ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                setError("");
                void api(`/api/marketplace/orders/${order.id}/sign-off`, { method: "POST", body: JSON.stringify({ confirmed }) })
                  .then(() => load())
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not release payout"));
              }}
            >
              <label className="row">
                <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
                I received the item and authorize releasing the Protected Payment
              </label>
              <button className="btn" type="submit" disabled={!confirmed}>Confirm Received & Release Payout</button>
            </form>
          ) : null}
          {(isOrderBuyer || isOrderSeller) && !["completed", "cancelled", "refunded"].includes(order.status) ? (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                setError("");
                void api(`/api/marketplace/orders/${order.id}/dispute`, {
                  method: "POST",
                  body: JSON.stringify({ reason: "suspected_scam", details: disputeDetails }),
                })
                  .then(() => {
                    setNotice("Dispute opened. The Protected Payment is frozen.");
                    return load();
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not open dispute"));
              }}
            >
              <h3>Open Dispute</h3>
              <textarea value={disputeDetails} onChange={(event) => setDisputeDetails(event.target.value)} minLength={8} required rows={3} />
              <button className="btn danger" type="submit">Open Dispute & Freeze Payment</button>
            </form>
          ) : null}
          {order.dispute ? <p className="notice">Dispute {order.dispute.status}: {order.dispute.details}</p> : null}
        </section>
      ) : null}

      {!isSeller ? (
        <section className="card stack">
          <h2>Message Seller / Make Offer</h2>
          <p className="muted">A Bunny membership ($0.99 USD/month + applicable taxes) unlocks buyer-to-seller messaging and offers. Keep payment talk to meeting in person.</p>
          <MarketplaceSafetyCallout compact />
          <form className="stack" onSubmit={(event) => void sendOffer(event)}>
            <div className="marketplace-pills">
              <button type="button" onClick={() => setOfferAmount(String(((listing.priceCents * 0.9) / 100).toFixed(2)))}>10% off</button>
              <button type="button" onClick={() => setOfferAmount(String(((listing.priceCents * 0.85) / 100).toFixed(2)))}>15% off</button>
              <button type="button" onClick={() => setOfferAmount(String((listing.priceCents / 100) || 0))}>Custom</button>
            </div>
            <div className="field"><label htmlFor="marketplace-offer-amount">Offer amount (USD)</label><input id="marketplace-offer-amount" inputMode="decimal" value={offerAmount} onChange={(event) => { setOfferAmount(event.target.value); if (offerError) setOfferError(""); }} /></div>
            <div className="field"><label htmlFor="marketplace-offer-note">Offer note</label><input id="marketplace-offer-note" value={offerMessage} onChange={(event) => setOfferMessage(event.target.value)} /></div>
            {marketplaceContentError(offerMessage) ? <div className="error">{marketplaceContentError(offerMessage)}</div> : null}
            {offerError ? <div className="error">{offerError}</div> : null}
            {offerNotice ? <div className="notice">{offerNotice}</div> : null}
            <button className="btn" type="submit">Make Offer</button>
          </form>
          <form className="stack" onSubmit={(event) => void sendMessage(event)}>
            <div className="field"><label>Message Seller</label><textarea value={chat} onChange={(event) => setChat(event.target.value)} rows={3} /></div>
            {marketplaceContentError(chat) ? <div className="error">{marketplaceContentError(chat)}</div> : null}
            <button className="btn secondary" type="submit">Message Seller</button>
          </form>
          {user && listing.seller.id !== user.id ? (
            <button
              className="btn secondary"
              type="button"
              onClick={() => {
                setError("");
                void api(`/api/marketplace/users/${listing.seller.id}/block`, { method: "POST" })
                  .then(() => setNotice("Seller blocked. They can no longer message you or reserve with you."))
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not block this seller"));
              }}
            >
              Block seller
            </button>
          ) : null}
          <div className="chat">
            {messages.map((message) => (
              <div key={message.id} className={`bubble ${message.sender.id === user?.id ? "me" : ""}`}>
                <strong>{message.sender.name}</strong>
                <p>{message.body}</p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="card stack">
          <h2>Offers and messages</h2>
          <MarketplaceSafetyCallout compact />
          {offers.map((offer) => (
            <div key={offer.id} className="spread">
              <div>
                <strong>{offer.buyer.name}</strong> offered {formatMarketplacePrice(offer.amountCents)}
                <p className="muted">{offer.message || "No note"} · {offer.status}</p>
              </div>
              {offer.status === "pending" ? (
                <div className="row">
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      setError("");
                      void api(`/api/marketplace/offers/${offer.id}/accept`, { method: "POST" })
                        .then(() => load())
                        .catch((err) => setError(err instanceof Error ? err.message : "Could not accept that offer"));
                    }}
                  >
                    Accept
                  </button>
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => {
                      setError("");
                      void api(`/api/marketplace/offers/${offer.id}/decline`, { method: "POST" })
                        .then(() => load())
                        .catch((err) => setError(err instanceof Error ? err.message : "Could not decline that offer"));
                    }}
                  >
                    Decline
                  </button>
                </div>
              ) : null}
            </div>
          ))}
          <form className="stack" onSubmit={(event) => void sendMessage(event)}>
            <div className="field"><label>Reply</label><textarea value={chat} onChange={(event) => setChat(event.target.value)} rows={3} /></div>
            <button className="btn secondary" type="submit">Send reply</button>
          </form>
        </section>
      )}

      {!isSeller ? (
        <section className="card stack">
          <h2>Report Scam / Issue</h2>
          <p className="muted">Reporting places listing photos on legal hold so evidence cannot be deleted while Bunny reviews the report.</p>
          <select className="marketplace-pill-input" value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)}>
            {MARKETPLACE_REPORT_REASONS.map((reason) => (
              <option key={reason} value={reason}>{MARKETPLACE_REPORT_REASON_LABELS[reason]}</option>
            ))}
          </select>
          <textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} rows={3} placeholder="What happened?" />
          <button
            className="btn secondary"
            type="button"
            onClick={() => {
              if (!user) {
                navigate("/login");
                return;
              }
              setError("");
              void api(`/api/marketplace/listings/${listing.id}/report`, {
                method: "POST",
                body: JSON.stringify({ reason: reportReason, details: reportDetails, meetupId: meetup?.id }),
              })
                .then(() => setNotice("Thanks. This listing was reported and photos are on legal hold."))
                .catch((err) => setError(err instanceof Error ? err.message : "Could not report this listing"));
            }}
          >
            Report Scam / Issue
          </button>
        </section>
      ) : null}
    </div>
  );
}
