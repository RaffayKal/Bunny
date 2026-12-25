import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";

export type AvailabilityNotice = {
  id: string;
  type: "offer" | "booking_request" | "hire_interest" | "dating_interest";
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

  useEffect(() => {
    void refresh().catch(() => {
      setCount(0);
      setItems([]);
    });
  }, [user?.id, user?.membershipActive]);

  return { count, items, refresh };
}

export function AvailabilityAlerts({
  items,
  membershipActive,
}: {
  items: AvailabilityNotice[];
  membershipActive: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className="stack">
      {items.map((item) => (
        <div key={item.id} className="offer-banner">
          <div className="spread">
            <strong>{item.title}</strong>
            <span className="badge warn">New</span>
          </div>
          <p>{item.body}</p>
          <p className="muted">Contact details stay hidden until both sides can message in Bunny.</p>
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
