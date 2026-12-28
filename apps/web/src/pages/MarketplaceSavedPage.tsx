import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatMarketplacePrice, marketplaceListedRecently, type MarketplaceListingDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { EditorialPhoto, editorialAltForKind, editorialForKind } from "../components/EditorialPhoto";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

export function MarketplaceSavedPage() {
  const { user, loading: authLoading } = useAuth();
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadSeqRef = useRef(0);

  async function load() {
    if (!user) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ listings: MarketplaceListingDto[] }>("/api/marketplace/saved");
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setListings(data.listings);
    } catch (err) {
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setError(err instanceof Error ? err.message : "Could not load saved items");
    } finally {
      if (isCurrentLoad(loadSeqRef, seq)) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [user?.id]);

  useLiveReload(() => {
    void load();
  });

  if (authLoading) {
    return (
      <div className="card">
        <h1>Saved Items</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Saved Items</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>Saved Items</h1>
      {error ? <div className="error">{error}</div> : null}
      {loading ? <p>Loading saved items…</p> : null}
      <div className="marketplace-grid">
        {listings.map((listing) => (
          <Link key={listing.id} to={`/marketplace/${listing.id}`} className="marketplace-card">
            <div className="marketplace-card-photo">
              <EditorialPhoto
                src={listing.coverPhoto?.url}
                fallback={editorialForKind("listing", listing.category, listing.title)}
                alt={listing.title}
                fallbackAlt={editorialAltForKind("listing", listing.category, listing.title)}
              />
              <span className="marketplace-price">{formatMarketplacePrice(listing.priceCents)}</span>
            </div>
            <div className="marketplace-card-body">
              <strong>{listing.title}</strong>
              <p className="muted">{[listing.city, listing.county].filter(Boolean).join(" · ")}</p>
              <p className="muted">{marketplaceListedRecently(listing.createdAt)}</p>
            </div>
          </Link>
        ))}
      </div>
      {!loading && !error && listings.length === 0 ? <p className="muted">No saved Marketplace items yet.</p> : null}
    </div>
  );
}
