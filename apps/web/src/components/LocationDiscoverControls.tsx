import { DISTANCE_RADIUS_MILES } from "@bunny/shared";
import { useRoyalLocation } from "../lib/location";
import { LocationToggle } from "./LocationToggle";

export function LocationDiscoverControls({ compact = false }: { compact?: boolean }) {
  const {
    toggleLocation,
    locating,
    locationError,
    radiusMiles,
    radiusNotice,
    setRadiusMiles,
    locationEnabled,
  } = useRoyalLocation();
  return (
    <div className={`location-discover${compact ? " compact" : ""}`}>
      <LocationToggle
        checked={locationEnabled}
        busy={locating}
        compact={compact}
        onToggle={() => void toggleLocation()}
      />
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
      {locationEnabled ? <span className="muted">Showing closest first</span> : null}
      {radiusNotice ? <span className="muted location-radius-notice">{radiusNotice}</span> : null}
      {locationError ? <span className="muted">{locationError}. You can still pick a country or city.</span> : null}
    </div>
  );
}
