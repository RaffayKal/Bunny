export function LocationToggle({
  checked,
  busy = false,
  compact = false,
  onToggle,
}: {
  checked: boolean;
  busy?: boolean;
  compact?: boolean;
  onToggle: () => void;
}) {
  const status = busy ? (checked ? "Turning off…" : "Finding location…") : checked ? "Location on" : "Location off";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="Use my location"
      aria-busy={busy || undefined}
      className={`location-toggle${checked ? " is-on" : " is-off"}${compact ? " compact" : ""}`}
      disabled={busy}
      onClick={onToggle}
    >
      <span className="location-toggle-copy">
        <span className="location-toggle-title">Use my location</span>
        <span className="location-toggle-status">{status}</span>
      </span>
      <span className="location-toggle-track" aria-hidden="true">
        <span className="location-toggle-word">{checked ? "ON" : "OFF"}</span>
        <span className="location-toggle-thumb" />
      </span>
    </button>
  );
}
