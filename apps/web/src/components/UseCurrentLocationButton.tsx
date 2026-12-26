import { useState } from "react";
import { requestBrowserLocation } from "../lib/geo";

export function UseCurrentLocationButton({
  onLocated,
}: {
  onLocated: (coords: { latitude: number; longitude: number }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  return (
    <div className="use-current-location">
      <button
        className="btn secondary"
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError("");
          setSaved(false);
          void requestBrowserLocation()
            .then((coords) => {
              onLocated(coords);
              setSaved(true);
            })
            .catch((err) => setError(err instanceof Error ? err.message : "Could not read your location"))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "Finding location…" : saved ? "Location attached" : "Use my current location"}
      </button>
      {saved ? <p className="muted">Precise location attached. Country and city still work.</p> : null}
      {error ? <p className="muted">{error}. Country and city still work.</p> : null}
    </div>
  );
}
