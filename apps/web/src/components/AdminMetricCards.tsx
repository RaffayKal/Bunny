import type { ReactNode } from "react";
import type { AdminHomeMetricKey } from "../lib/adminMetrics";

export function AdminMetricCard({
  metricKey,
  label,
  value,
  detail,
  onInspect,
}: {
  metricKey: AdminHomeMetricKey;
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  onInspect: (metricKey: AdminHomeMetricKey) => void;
}) {
  return (
    <button
      type="button"
      className="stat-card stat-card-button"
      onClick={() => onInspect(metricKey)}
      aria-label={`Inspect ${label}`}
    >
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      {detail ? <span className="muted">{detail}</span> : null}
      <span className="stat-card-cue" aria-hidden="true">
        Inspect ›
      </span>
    </button>
  );
}
