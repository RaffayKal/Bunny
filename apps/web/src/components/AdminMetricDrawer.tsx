import { useEffect } from "react";
import { formatMoney } from "@bunny/shared";
import type { AdminMetricDrilldown } from "../lib/adminMetrics";

type Props = {
  open: boolean;
  loading: boolean;
  error: string;
  drilldown: AdminMetricDrilldown | null;
  onClose: () => void;
};

function formatFieldValue(value: string) {
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  return value;
}

export function AdminMetricDrawer({ open, loading, error, drilldown, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="admin-metric-drawer" role="dialog" aria-modal="true" aria-labelledby="admin-metric-drawer-title">
      <button className="admin-metric-drawer-backdrop" type="button" aria-label="Close metric details" onClick={onClose} />
      <div className="admin-metric-drawer-panel">
        <div className="admin-metric-drawer-head">
          <button className="btn secondary" type="button" onClick={onClose}>
            Back
          </button>
          <div>
            <p className="royal-kicker">Admin inspect</p>
            <h2 id="admin-metric-drawer-title">{drilldown?.title || "Metric details"}</h2>
          </div>
          <button className="btn secondary" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="admin-metric-drawer-body">
          {loading && <p className="muted">Loading live records…</p>}
          {error && <div className="error">{error}</div>}
          {!loading && !error && drilldown && (
            <>
              <div className="admin-metric-summary">
                <div>
                  <span className="muted">Records</span>
                  <strong>{drilldown.count}</strong>
                </div>
                {drilldown.amount !== null && (
                  <div>
                    <span className="muted">Amount</span>
                    <strong>{formatMoney(drilldown.amount, "USD", "en-US")}</strong>
                  </div>
                )}
                {drilldown.summary.map((item) => (
                  <div key={item.label}>
                    <span className="muted">{item.label}</span>
                    <strong>{formatFieldValue(item.value)}</strong>
                  </div>
                ))}
              </div>
              {drilldown.items.length === 0 ? (
                <p className="muted">{drilldown.emptyMessage}</p>
              ) : (
                <div className="admin-metric-list">
                  {drilldown.items.map((item) => (
                    <article key={item.id} className="admin-metric-item">
                      <div className="admin-metric-item-head">
                        <div>
                          <strong>{item.title}</strong>
                          {item.subtitle ? <p className="muted">{item.subtitle}</p> : null}
                        </div>
                        {item.badge ? <span className="admin-metric-badge">{item.badge}</span> : null}
                      </div>
                      {typeof item.amount === "number" ? (
                        <p className="admin-metric-amount">{formatMoney(item.amount, item.currency || "USD", "en-US")}</p>
                      ) : null}
                      <dl>
                        {item.fields.map((field) => (
                          <div key={`${item.id}-${field.label}`}>
                            <dt>{field.label}</dt>
                            <dd>{formatFieldValue(field.value)}</dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
