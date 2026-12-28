import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney, localeForCountry, locationLabel, type HelperListing } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { isCurrentLoad, useLiveReload } from "../lib/liveSync";

export function FavoritesPage() {
  const { user, loading: authLoading } = useAuth();
  const [favorites, setFavorites] = useState<HelperListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadSeqRef = useRef(0);

  async function load() {
    if (!user) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ favorites: HelperListing[] }>("/api/favorites");
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setFavorites(data.favorites);
    } catch (err) {
      if (!isCurrentLoad(loadSeqRef, seq)) return;
      setError(err instanceof Error ? err.message : "Could not load favorites");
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
        <h1>Favorites</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Favorites</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>Favorites</h1>
      {error ? <div className="error">{error}</div> : null}
      {loading ? <div className="skeleton" style={{ minHeight: 180 }} /> : null}
      <div className="grid jobs">
        {favorites.map((helper) => (
          <div key={helper.id} className="card">
            <div className="spread">
              <strong>{helper.name}</strong>
              {helper.topBunny && <span className="badge">Top Bunny</span>}
            </div>
            <p className="muted">{locationLabel(helper)}</p>
            <p>{helper.reliabilityPercent}% reliable · {helper.completedJobsCount} jobs</p>
            {helper.matchedService && (
              <p>
                {formatMoney(helper.matchedService.rateAmount, helper.matchedService.currency, localeForCountry(helper.country))}
                {helper.matchedService.rateType === "hourly" ? "/hr" : " flat"}
              </p>
            )}
            <Link className="btn" to={`/helpers/${helper.id}`}>Book Again</Link>
          </div>
        ))}
      </div>
      {!loading && !error && favorites.length === 0 && (
        <div className="empty-state">
          <h2>No favorites yet</h2>
          <p className="muted">Save a helper from their profile to rebook in one tap.</p>
          <Link className="btn" to="/">Browse categories</Link>
        </div>
      )}
    </div>
  );
}
