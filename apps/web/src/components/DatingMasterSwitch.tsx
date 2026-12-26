type Props = {
  enabled: boolean;
  busy?: boolean;
  onToggle: (enabled: boolean) => void;
};

export function datingSwitchStatus(enabled: boolean) {
  return enabled ? "Dating is SHOWN (Phase 3)" : "Dating is HIDDEN (Phase 1)";
}

export function datingSwitchHelper(enabled: boolean) {
  if (enabled) {
    return "Dating is visible across the app. Turning this OFF hides all Dating UI and /api/dating/* API routes while preserving all Dating profiles and data. Turning it back ON shows Dating immediately with no code deploy.";
  }
  return "Dating is hidden for Phase 1. All Dating UI and /api/dating/* API routes are off, and every Dating profile and record is preserved. Turning this ON shows Dating immediately with no code deploy. Admins can still inspect Dating profiles, reports, and matches from Admin Home.";
}

export function DatingMasterSwitch({ enabled, busy = false, onToggle }: Props) {
  return (
    <section className={`card dating-master-switch ${enabled ? "is-on" : "is-off"}`} aria-labelledby="dating-master-switch-title">
      <p className="royal-kicker">Show / Hide Dating · Phase 1 / Phase 3</p>
      <div className="dating-master-switch-row">
        <div>
          <h2 id="dating-master-switch-title">{datingSwitchStatus(enabled)}</h2>
          <p className="muted">{datingSwitchHelper(enabled)}</p>
        </div>
        <button
          type="button"
          className="dating-master-toggle"
          role="switch"
          aria-checked={enabled}
          aria-label={enabled ? "Hide Dating" : "Show Dating"}
          disabled={busy}
          onClick={() => onToggle(!enabled)}
        >
          <span className="dating-master-toggle-track" aria-hidden="true">
            <span className="dating-master-toggle-thumb" />
          </span>
          <span className="dating-master-toggle-label">{enabled ? "SHOWN" : "HIDDEN"}</span>
        </button>
      </div>
    </section>
  );
}
