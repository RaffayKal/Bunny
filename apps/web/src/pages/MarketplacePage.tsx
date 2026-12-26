import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
  MARKETPLACE_CONDITION_LABELS,
  formatMarketplacePrice,
  marketplaceListedRecently,
  type MarketplaceListingDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountrySelect } from "../components/CountrySelect";
import { MarketplacePhoto } from "../components/MarketplacePhoto";

export function MarketplacePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [listings, setListings] = useState<MarketplaceListingDto[]>([]);
  const [counties, setCounties] = useState<string[]>([]);
  const [q, setQ] = useState(search.get("q") || "");
  const [category, setCategory] = useState("");
  const [condition, setCondition] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [country, setCountry] = useState(search.get("country") || "");
  const [county, setCounty] = useState("");
  const [city, setCity] = useState(search.get("city") || "");
  const [sort, setSort] = useState("newest");
  const [error, setError] = useState("");

  async function load() {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (category) params.set("category", category);
    if (condition) params.set("condition", condition);
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    if (country) params.set("country", country);
    if (county) params.set("county", county);
    if (city) params.set("city", city);
    if (sort) params.set("sort", sort);
    const data = await api<{ listings: MarketplaceListingDto[]; counties: string[] }>(`/api/marketplace/listings?${params.toString()}`);
    setListings(data.listings);
    setCounties(data.counties || []);
  }

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Could not load Marketplace"));
  }, [q, category, condition, minPrice, maxPrice, country, county, city, sort, user?.id]);

  const countySuggestions = useMemo(() => {
    const needle = county.trim().toLowerCase();
    if (!needle) return counties.slice(0, 8);
    return counties.filter((item) => item.toLowerCase().includes(needle)).slice(0, 8);
  }, [counties, county]);

  async function toggleSave(listing: MarketplaceListingDto) {
    if (!user) {
      navigate("/login");
      return;
    }
    const path = `/api/marketplace/listings/${listing.id}/save`;
    const data = await api<{ listing: MarketplaceListingDto }>(path, { method: listing.saved ? "DELETE" : "POST" });
    setListings((current) => current.map((item) => (item.id === listing.id ? data.listing : item)));
  }

  return (
    <div className="stack marketplace-page">
      <section className="marketplace-hero">
        <div>
          <p className="badge">$0 listing fees · $0 seller commissions · $0 paid boosts</p>
          <h1>Buy and sell locally on Bunny Marketplace</h1>
          <p>Browse photo listings for free. Every item needs at least 3 real photos. Messaging and offers use the $0.99 USD/month + applicable taxes membership.</p>
        </div>
        <div className="row">
          <Link className="btn" to="/marketplace/sell">Sell an Item</Link>
          {user ? <Link className="btn secondary" to="/marketplace/mine">My Listings</Link> : null}
          {user ? <Link className="btn secondary" to="/marketplace/saved">Saved Items</Link> : null}
        </div>
      </section>

      <form
        className="marketplace-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          void load().catch((err) => setError(err instanceof Error ? err.message : "Could not filter listings"));
        }}
      >
        <input className="marketplace-search" aria-label="Search Marketplace" placeholder="Search Marketplace" value={q} onChange={(event) => setQ(event.target.value)} />
        <div className="marketplace-pills">
          <button type="button" className={!category ? "active" : ""} onClick={() => setCategory("")}>All</button>
          {MARKETPLACE_CATEGORIES.map((item) => (
            <button key={item} type="button" className={category === item ? "active" : ""} onClick={() => setCategory(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="marketplace-filters">
          <input className="marketplace-pill-input" aria-label="Minimum price" inputMode="decimal" placeholder="Min $" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} />
          <input className="marketplace-pill-input" aria-label="Maximum price" inputMode="decimal" placeholder="Max $" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} />
          <select className="marketplace-pill-input" aria-label="Condition" value={condition} onChange={(event) => setCondition(event.target.value)}>
            <option value="">Any condition</option>
            {MARKETPLACE_CONDITIONS.map((item) => (
              <option key={item} value={item}>{MARKETPLACE_CONDITION_LABELS[item]}</option>
            ))}
          </select>
          <CountrySelect value={country} onChange={setCountry} allowEmpty />
          <input className="marketplace-pill-input" aria-label="County" placeholder="County" value={county} onChange={(event) => setCounty(event.target.value)} />
          <input className="marketplace-pill-input" aria-label="City" placeholder="City" value={city} onChange={(event) => setCity(event.target.value)} />
          <select className="marketplace-pill-input" aria-label="Sort listings" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="newest">Newest</option>
            <option value="price_asc">Price Low-High</option>
            <option value="price_desc">Price High-Low</option>
          </select>
        </div>
        {countySuggestions.length > 0 ? (
          <div className="county-chips">
            {countySuggestions.map((item) => (
              <button key={item} type="button" className={county === item ? "active" : ""} onClick={() => setCounty(item)}>
                {item}
              </button>
            ))}
          </div>
        ) : null}
      </form>

      {error ? <div className="error">{error}</div> : null}

      <div className="marketplace-grid">
        {listings.map((listing) => (
          <article key={listing.id} className="marketplace-card">
            <Link to={`/marketplace/${listing.id}`} className="marketplace-card-photo">
              {listing.coverPhoto ? (
                <MarketplacePhoto src={listing.coverPhoto.url} alt={listing.title} />
              ) : (
                <div className="marketplace-photo-fallback" />
              )}
              <span className="marketplace-price">{formatMarketplacePrice(listing.priceCents)}</span>
              <span className="badge marketplace-condition">{MARKETPLACE_CONDITION_LABELS[listing.condition as keyof typeof MARKETPLACE_CONDITION_LABELS] || listing.condition}</span>
            </Link>
            <div className="marketplace-card-body">
              <div className="spread">
                <Link to={`/marketplace/${listing.id}`}><strong>{listing.title}</strong></Link>
                <button
                  type="button"
                  className={`marketplace-heart ${listing.saved ? "saved" : ""}`}
                  aria-label={listing.saved ? "Unsave item" : "Save item"}
                  onClick={() => void toggleSave(listing).catch((err) => setError(err instanceof Error ? err.message : "Could not save item"))}
                >
                  {listing.saved ? "♥" : "♡"}
                </button>
              </div>
              <div className="row">
                <span className="badge">{MARKETPLACE_CONDITION_LABELS[listing.condition as keyof typeof MARKETPLACE_CONDITION_LABELS] || listing.condition}</span>
                {listing.negotiable ? <span className="badge">OBO</span> : null}
              </div>
              <p className="muted">{[listing.city, listing.county].filter(Boolean).join(" · ")}</p>
              <p className="muted">{marketplaceListedRecently(listing.createdAt)}</p>
            </div>
          </article>
        ))}
      </div>
      {listings.length === 0 ? (
        <div className="empty-state">
          <h2>No listings match</h2>
          <p className="muted">Try another search, or list an item for free.</p>
          <Link className="btn" to="/marketplace/sell">Sell an Item</Link>
        </div>
      ) : null}
    </div>
  );
}
