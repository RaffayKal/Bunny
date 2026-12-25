import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";

export type AvailabilityNotice = {
  id: string;
  type: "offer" | "booking_request" | "hire_interest" | "dating_interest" | "dating_match";
  title: string;
  body: string;
  href: string;
  cta: string;
  interestId?: string;
};

export function useAvailabilityAlerts() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AvailabilityNotice[]>([]);

  async function refresh() {
    if (!user) {
      setCount(0);
      setItems([]);
      return;
    }
    const data = await api<{ count: number; items: AvailabilityNotice[] }>("/api/notifications");
    setCount(data.count);
    setItems(data.items);
  }

  async function dismiss(id: string) {
    await api("/api/notifications/dismiss", { method: "POST", body: JSON.stringify({ id }) });
    setItems((current) => current.filter((item) => item.id !== id));
    setCount((current) => Math.max(0, current - 1));
  }

  async function dismissAll() {
    await api("/api/notifications/dismiss-all", { method: "POST" });
    setItems([]);
    setCount(0);
  }

  useEffect(() => {
    void refresh().catch(() => {
      setCount(0);
      setItems([]);
    });
  }, [user?.id, user?.membershipActive, user?.notifyInApp]);

  return { count, items, refresh, dismiss, dismissAll };
}

export function AvailabilityAlerts({
  items,
  membershipActive,
  onDismiss,
  onDismissAll,
}: {
  items: AvailabilityNotice[];
  membershipActive: boolean;
  onDismiss?: (id: string) => void;
  onDismissAll?: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="stack">
      {onDismissAll ? (
        <div className="spread">
          <strong>Notifications</strong>
          <button className="btn secondary" type="button" onClick={onDismissAll}>Dismiss all</button>
        </div>
      ) : null}
      {items.map((item) => (
        <div key={item.id} className="offer-banner">
          <div className="spread">
            <strong>{item.title}</strong>
            <div className="row">
              <span className="badge warn">New</span>
              {onDismiss ? (
                <button className="btn secondary" type="button" onClick={() => onDismiss(item.id)} aria-label={`Dismiss ${item.title}`}>
                  Dismiss
                </button>
              ) : null}
            </div>
          </div>
          <p>{item.body}</p>
          <p className="muted">
            {item.type === "dating_interest" || item.type === "dating_match"
              ? "Dating stays in a private match chat. Contact details stay hidden."
              : "Contact details stay hidden until both sides can message in Bunny."}
          </p>
          <div className="row">
            <Link className="btn secondary" to={item.href}>View details</Link>
            {!membershipActive && item.type !== "dating_interest" && item.type !== "dating_match" ? (
              <Link className="btn" to={withReturnTo("/membership", item.href)}>
                {item.cta}
              </Link>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationCenter({
  items,
  count,
  membershipActive,
  onDismiss,
  onDismissAll,
}: {
  items: AvailabilityNotice[];
  count: number;
  membershipActive: boolean;
  onDismiss: (id: string) => void;
  onDismissAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="notification-center">
      <button className="notification-bell" type="button" aria-label="Notifications" onClick={() => setOpen((value) => !value)}>
        Alerts{count > 0 ? <span className="badge warn">{count}</span> : null}
      </button>
      {open ? (
        <div className="notification-sheet" role="dialog" aria-label="Notification center">
          <div className="spread">
            <strong>Notifications</strong>
            <div className="row">
              {items.length > 0 ? <button className="btn secondary" type="button" onClick={onDismissAll}>Clear all</button> : null}
              <button className="btn secondary" type="button" onClick={() => setOpen(false)}>Close</button>
            </div>
          </div>
          {items.length === 0 ? <p className="muted">No notifications.</p> : (
            <AvailabilityAlerts items={items} membershipActive={membershipActive} onDismiss={onDismiss} />
          )}
        </div>
      ) : null}
    </div>
  );
}
