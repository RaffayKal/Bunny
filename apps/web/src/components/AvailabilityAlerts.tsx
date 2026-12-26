import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { withReturnTo } from "../lib/drafts";
import { useLiveReload } from "../lib/liveSync";
import { IconBell } from "./RoyalIcons";

export type AvailabilityNotice = {
  id: string;
  type: "offer" | "booking_request" | "hire_interest" | "dating_interest" | "dating_match" | "verification_review";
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
  const [error, setError] = useState("");

  async function refresh() {
    if (!user) {
      setCount(0);
      setItems([]);
      setError("");
      return;
    }
    const data = await api<{ count: number; items: AvailabilityNotice[] }>("/api/notifications");
    setCount(data.count);
    setItems(data.items);
    setError("");
  }

  async function dismiss(id: string) {
    try {
      await api("/api/notifications/dismiss", { method: "POST", body: JSON.stringify({ id }) });
      setItems((current) => current.filter((item) => item.id !== id));
      setCount((current) => Math.max(0, current - 1));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not dismiss that notification");
    }
  }

  async function dismissAll() {
    try {
      await api("/api/notifications/dismiss-all", { method: "POST" });
      setItems([]);
      setCount(0);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not dismiss notifications");
    }
  }

  useEffect(() => {
    void refresh().catch((err) => {
      setCount(0);
      setItems([]);
      setError(err instanceof Error ? err.message : "Could not load notifications");
    });
  }, [user?.id, user?.membershipActive, user?.notifyInApp]);

  useLiveReload(() => {
    void refresh().catch((err) => {
      setCount(0);
      setItems([]);
      setError(err instanceof Error ? err.message : "Could not load notifications");
    });
  });

  return { count, items, error, refresh, dismiss, dismissAll };
}

export function AvailabilityAlerts({
  items,
  membershipActive,
  onDismiss,
  onDismissAll,
  error,
}: {
  items: AvailabilityNotice[];
  membershipActive: boolean;
  onDismiss?: (id: string) => void;
  onDismissAll?: () => void;
  error?: string;
}) {
  if (items.length === 0 && !error) return null;
  return (
    <div className="stack">
      {error ? <div className="error">{error}</div> : null}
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
  error,
}: {
  items: AvailabilityNotice[];
  count: number;
  membershipActive: boolean;
  onDismiss: (id: string) => void;
  onDismissAll: () => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const [sheetStyle, setSheetStyle] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const bell = bellRef.current;
      if (!bell) return;
      const rect = bell.getBoundingClientRect();
      const margin = 12;
      const compact = window.innerWidth <= 640;
      const width = compact ? window.innerWidth - margin * 2 : Math.min(380, window.innerWidth - margin * 2);
      const alignRight = rect.left + rect.width / 2 >= window.innerWidth / 2;
      let left = compact ? margin : alignRight ? rect.right - width : rect.left;
      left = Math.max(margin, Math.min(left, window.innerWidth - margin - width));
      const top = Math.min(rect.bottom + 8, window.innerHeight - margin);
      setSheetStyle({
        position: "fixed",
        top: compact ? Math.max(top, 72) : top,
        left,
        right: "auto",
        width,
        maxWidth: "calc(100vw - 24px)",
        maxHeight: compact
          ? "calc(100vh - 160px)"
          : `min(70vh, calc(100vh - ${Math.round(top + margin)}px))`,
        zIndex: 50,
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  return (
    <div className="notification-center">
      <button ref={bellRef} className="notification-bell" type="button" aria-label="Notifications" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="notification-bell-icon" aria-hidden="true"><IconBell /></span>
        <span className="notification-bell-label">Alerts</span>
        {count > 0 ? <span className="badge warn">{count}</span> : null}
      </button>
      {open ? (
        <div className="notification-sheet" role="dialog" aria-label="Notification center" style={sheetStyle}>
          <div className="spread">
            <strong>Notifications</strong>
            <div className="row">
              {items.length > 0 ? <button className="btn secondary" type="button" onClick={onDismissAll}>Clear all</button> : null}
              <button className="btn secondary" type="button" onClick={() => setOpen(false)}>Close</button>
            </div>
          </div>
          {error ? <div className="error">{error}</div> : null}
          {items.length === 0 ? <p className="muted">No notifications.</p> : (
            <AvailabilityAlerts items={items} membershipActive={membershipActive} onDismiss={onDismiss} />
          )}
        </div>
      ) : null}
    </div>
  );
}
