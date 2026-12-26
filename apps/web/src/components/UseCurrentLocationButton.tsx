import { useState } from "react";
import { requestBrowserLocation } from "../lib/geo";
import { useRoyalLocation } from "../lib/location";
import { LocationToggle } from "./LocationToggle";

export function UseCurrentLocationButton({
  active,
  onLocated,
  onCleared,
}: {
  active?: boolean;
  onLocated: (coords: { latitude: number; longitude: number }) => void;
  onCleared?: () => void;
}) {
  const { latitude, longitude } = useRoyalLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const checked = active ?? saved;

  async function turnOn() {
    setBusy(true);
    setError("");
    try {
      const coords =
        latitude != null && longitude != null
          ? { latitude, longitude }
          : await requestBrowserLocation();
      onLocated(coords);
      setSaved(true);
    } catch (err) {
      setSaved(false);
      onCleared?.();
      setError(err instanceof Error ? err.message : "Could not read your location");
    } finally {
      setBusy(false);
    }
  }

  function turnOff() {
    setSaved(false);
    setError("");
    onCleared?.();
  }

  return (
    <div className="use-current-location">
      <LocationToggle
        checked={checked}
        busy={busy}
        onToggle={() => {
          if (checked) turnOff();
          else void turnOn();
        }}
      />
      {checked ? <p className="muted">Precise location attached. Country and city still work.</p> : null}
      {error ? <p className="muted">{error}. Country and city still work.</p> : null}
    </div>
  );
}
