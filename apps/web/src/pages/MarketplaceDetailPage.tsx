import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  MARKETPLACE_CONDITION_LABELS,
  MARKETPLACE_FULFILLMENT_LABELS,
  MARKETPLACE_REPORT_REASONS,
  marketplaceContentError,
  formatMarketplacePrice,
  marketplaceListedRecently,
  type MarketplaceListingDto,
  type MarketplaceMessageDto,
  type MarketplaceOfferDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "../components/EditorialPhoto";
import { RoyalHeartSave, RoyalMember } from "../components/RoyalChrome";
import { DividerGem } from "../components/Ornaments";
import { withReturnTo } from "../lib/drafts";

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
  const [chat, setChat] = useState("");
  const [reportReason, setReportReason] = useState<(typeof MARKETPLACE_REPORT_REASONS)[number]>("misleading");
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

  if (!listing) return <div className="card">{error || "Loading listing…"}</div>;

  const currentListing = listing;
  const photos = currentListing.photos;
  const current = photos[photoIndex] || currentListing.coverPhoto;
  const isSeller = user?.id === currentListing.seller.id;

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
      setError(blocked);
      return;
    }
    try {
      await api(`/api/marketplace/listings/${currentListing.id}/offers`, {
        method: "POST",
        body: JSON.stringify({ amountCents: Math.round(Number(offerAmount || 0) * 100), message: offerMessage }),
      });
      setNotice("Offer sent.");
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigate("/membership");
      else setError(err instanceof Error ? err.message : "Could not send offer");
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
        <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
        <div className="royal-seller-card">
          <RoyalMember name={listing.seller.name} />
          <p>Seller: <Link to={`/people/${listing.seller.id}`}>{listing.seller.name}</Link> · {listing.seller.city}</p>
        </div>
      </section>

      {error ? <div className="error">{error}</div> : null}
      {notice ? <div className="notice">{notice}</div> : null}

      {!isSeller ? (
        <section className="card stack">
          <h2>Message Seller / Make Offer</h2>
          <p className="muted">A Bunny membership ($0.99 USD/month + applicable taxes) unlocks buyer-to-seller messaging and offers.</p>
          <form className="stack" onSubmit={(event) => void sendOffer(event)}>
            <div className="marketplace-pills">
              <button type="button" onClick={() => setOfferAmount(String(((listing.priceCents * 0.9) / 100).toFixed(2)))}>10% off</button>
              <button type="button" onClick={() => setOfferAmount(String(((listing.priceCents * 0.85) / 100).toFixed(2)))}>15% off</button>
              <button type="button" onClick={() => setOfferAmount(String((listing.priceCents / 100) || 0))}>Custom</button>
            </div>
            <div className="field"><label>Offer amount (USD)</label><input value={offerAmount} onChange={(event) => setOfferAmount(event.target.value)} /></div>
            <div className="field"><label>Offer note</label><input value={offerMessage} onChange={(event) => setOfferMessage(event.target.value)} /></div>
            {marketplaceContentError(offerMessage) ? <div className="error">{marketplaceContentError(offerMessage)}</div> : null}
            <button className="btn" type="submit">Make Offer</button>
          </form>
          <form className="stack" onSubmit={(event) => void sendMessage(event)}>
            <div className="field"><label>Message Seller</label><textarea value={chat} onChange={(event) => setChat(event.target.value)} rows={3} /></div>
            {marketplaceContentError(chat) ? <div className="error">{marketplaceContentError(chat)}</div> : null}
            <button className="btn secondary" type="submit">Message Seller</button>
          </form>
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
          <h2>Report listing</h2>
          <select className="marketplace-pill-input" value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)}>
            {MARKETPLACE_REPORT_REASONS.map((reason) => <option key={reason} value={reason}>{reason.replaceAll("_", " ")}</option>)}
          </select>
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
                body: JSON.stringify({ reason: reportReason }),
              })
                .then(() => setNotice("Thanks. This listing was reported."))
                .catch((err) => setError(err instanceof Error ? err.message : "Could not report this listing"));
            }}
          >
            Report
          </button>
        </section>
      ) : null}
    </div>
  );
}
