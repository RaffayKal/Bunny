import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { NotificationItemDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";

export type AvailabilityNotice = NotificationItemDto;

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
    await api(`/api/notifications/${encodeURIComponent(id)}/dismiss`, { method: "POST" });
    window.dispatchEvent(new Event("bunny-notifications"));
  }

  async function dismissAll() {
    await api("/api/notifications/dismiss-all", { method: "POST" });
    window.dispatchEvent(new Event("bunny-notifications"));
  }

  useEffect(() => {
    const load = () => {
      void refresh().catch(() => {
        setCount(0);
        setItems([]);
      });
    };
    load();
    window.addEventListener("bunny-notifications", load);
    return () => window.removeEventListener("bunny-notifications", load);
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
                <button className="btn secondary" type="button" onClick={() => onDismiss(item.id)}>Dismiss</button>
              ) : null}
            </div>
          </div>
          <p>{item.body}</p>
          <p className="muted">
            {item.type === "dating_interest" || item.type === "dating_match"
              ? "Dating stays in a private chat. Contact details stay hidden."
              : "Contact details stay hidden until both sides can message in Bunny."}
          </p>
          <div className="row">
            <Link className="btn secondary" to={item.href}>View details</Link>
            {!membershipActive ? (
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
