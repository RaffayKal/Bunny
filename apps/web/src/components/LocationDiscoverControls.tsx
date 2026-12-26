import { DISTANCE_RADIUS_MILES } from "@bunny/shared";
import { useRoyalLocation } from "../lib/location";

export function LocationDiscoverControls({ compact = false }: { compact?: boolean }) {
  const { locate, locating, locationError, radiusMiles, setRadiusMiles, latitude } = useRoyalLocation();
  return (
    <div className={`location-discover${compact ? " compact" : ""}`}>
      <button className="btn secondary" type="button" onClick={() => void locate()} disabled={locating}>
        {locating ? "Finding location…" : "Use my location"}
      </button>
      <label className="field location-radius">
        <span className="sr-only">Distance</span>
        <select
          aria-label="Distance"
          value={radiusMiles || ""}
          onChange={(event) => setRadiusMiles(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">Any distance</option>
          {DISTANCE_RADIUS_MILES.map((miles) => (
            <option key={miles} value={miles}>{miles} mi</option>
          ))}
        </select>
      </label>
      {latitude != null ? <span className="muted">Showing closest first</span> : null}
      {locationError ? <span className="muted">{locationError}. You can still pick a country or city.</span> : null}
    </div>
  );
}
