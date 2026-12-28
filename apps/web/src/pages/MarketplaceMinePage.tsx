import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  MARKETPLACE_LAST_PHOTOS_MESSAGE,
  MARKETPLACE_MIN_PHOTOS,
  formatMarketplacePrice,
  type MarketplaceListingDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { filesToDataUrls } from "../components/AuthImage";
import { MarketplacePhoto } from "../components/MarketplacePhoto";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

export function MarketplaceMinePage() {
  const { user, loading: authLoading } = useAuth();
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const loadSeqRef = useRef(0);

  async function load() {
    const seq = ++loadSeqRef.current;
    const data = await api<{ listings: MarketplaceListingDto[] }>("/api/marketplace/mine");
    if (!isCurrentLoad(loadSeqRef, seq)) return;
    setListings(data.listings);
  }

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    void load()
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load listings"))
      .finally(() => setLoading(false));
  }, [user?.id]);

  useLiveReload(() => {
    if (!user) return;
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load listings"));
  });

  if (authLoading) {
    return (
      <div className="card">
        <h1>My Listings</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>My Listings</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function setStatus(listing: MarketplaceListingDto, status: string) {
    try {
      await api(`/api/marketplace/listings/${listing.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update listing");
    }
  }

  return (
    <div className="stack">
      <div className="spread">
        <h1>My Listings</h1>
        <Link className="btn" to="/marketplace/sell">Sell an Item</Link>
      </div>
      {error ? <div className="error">{error}</div> : null}
      {loading ? <p>Loading listings…</p> : null}
      {listings.map((listing) => (
        <article key={listing.id} className="card stack">
          <div className="spread">
            <div>
              <Link to={`/marketplace/${listing.id}`}><strong>{listing.title}</strong></Link>
              <p className="muted">{formatMarketplacePrice(listing.priceCents)} · {listing.status} · {listing.photos.length} photos</p>
            </div>
            <div className="row">
              <button className="btn secondary" type="button" onClick={() => void setStatus(listing, "active")}>Active</button>
              <button className="btn secondary" type="button" onClick={() => void setStatus(listing, "pending")}>Pending</button>
              <span className="muted">Sold after verified in-person PIN handoff</span>
              <button
                className="btn danger"
                type="button"
                onClick={() => {
                  setError("");
                  void api(`/api/marketplace/listings/${listing.id}`, { method: "DELETE" })
                    .then(() => load())
                    .catch((err) => setError(err instanceof Error ? err.message : "Could not delete listing"));
                }}
              >
                Delete
              </button>
            </div>
          </div>
          <div className="marketplace-photo-editor">
            {listing.photos.map((photo) => (
              <div key={photo.id} className={`marketplace-photo-tile ${photo.isCover ? "cover" : ""}`}>
                <MarketplacePhoto src={photo.url} alt={listing.title} />
                <div className="row">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setError("");
                      void api(`/api/marketplace/listings/${listing.id}/photos/${photo.id}/cover`, { method: "POST" })
                        .then(() => load())
                        .catch((err) => setError(err instanceof Error ? err.message : "Could not set the cover photo"));
                    }}
                  >
                    Cover
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      if ((listing.status === "active" || listing.status === "pending") && listing.photos.length <= MARKETPLACE_MIN_PHOTOS) {
                        setError(MARKETPLACE_LAST_PHOTOS_MESSAGE);
                        return;
                      }
                      void api(`/api/marketplace/listings/${listing.id}/photos/${photo.id}`, { method: "DELETE" })
                        .then(() => load())
                        .catch((err) => setError(err instanceof Error ? err.message : "Could not delete photo"));
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          <label className="btn secondary">
            Add photo
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                setError("");
                void filesToDataUrls(event.target.files)
                  .then(async (photos) => {
                    for (const photo of photos) {
                      await api(`/api/marketplace/listings/${listing.id}/photos`, {
                        method: "POST",
                        body: JSON.stringify({ photo }),
                      });
                    }
                    await load();
                  })
                  .catch((err) => setError(err instanceof Error ? err.message : "Could not add that photo"));
              }}
            />
          </label>
        </article>
      ))}
      {!loading && listings.length === 0 ? <p className="muted">You have not listed anything yet.</p> : null}
    </div>
  );
}
