import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useRoyalLocation } from "../lib/location";
import { CountrySelect } from "./CountrySelect";
import { NotificationCenter, useAvailabilityAlerts } from "./AvailabilityAlerts";
import { IconBell } from "./RoyalIcons";
import { BunnyOpsDrawer } from "./BunnyOpsDrawer";
import { LocationDiscoverControls } from "./LocationDiscoverControls";
import { usePlatformControls } from "../lib/platformControls";
import { readStoredTheme, subscribeTheme, toggleTheme, type BunnyTheme } from "../lib/theme";

export function RoyalTopbar() {
  const { user, loading } = useAuth();
  const { datingEnabled } = usePlatformControls();
  const { country, city, setCountry, setCity, locationTrigger } = useRoyalLocation();
  const { count: alertCount, items: alerts, error: alertError, dismiss, dismissAll } = useAvailabilityAlerts();
  const locationRef = useRef<HTMLDivElement>(null);
  const [locationOpen, setLocationOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [theme, setTheme] = useState<BunnyTheme>(() => readStoredTheme());

  useEffect(() => subscribeTheme(setTheme), []);
  const firstName = user?.name.trim().split(/\s+/)[0] || "";
  const initials = user?.name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "";

  useEffect(() => {
    if (!locationOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!locationRef.current?.contains(event.target as Node)) setLocationOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setLocationOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [locationOpen]);

  return (
    <header className="royal-topbar">
      <div className="royal-location" ref={locationRef}>
        <button
          className="royal-location-trigger"
          type="button"
          aria-expanded={locationOpen}
          aria-haspopup="dialog"
          onClick={() => setLocationOpen((open) => !open)}
        >
          {locationTrigger}
        </button>
        {locationOpen ? (
          <div className="royal-location-pop" role="dialog" aria-label="Choose location">
            <CountrySelect value={country} onChange={setCountry} allowEmpty emptyLabel="Worldwide" hideFlags />
            <input
              aria-label="City, town, or region"
              placeholder="City or region"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <LocationDiscoverControls compact />
          </div>
        ) : null}
      </div>
      <nav className="royal-desktop-nav" aria-label="Primary">
        <NavLink to="/" end>Home</NavLink>
        <Link to="/job-board">Jobs</Link>
        <Link to="/marketplace">Marketplace</Link>
        {datingEnabled ? <Link to="/dating">Dating</Link> : null}
        <Link to="/custom-requests">Requests</Link>
        <Link to="/membership">Membership</Link>
      </nav>
      <div className="royal-topbar-actions">
        <button
          className="royal-desk-btn"
          type="button"
          aria-haspopup="dialog"
          aria-expanded={opsOpen}
          onClick={() => setOpsOpen(true)}
        >
          Desk
        </button>
        <button
          className="royal-desk-btn"
          type="button"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          onClick={() => setTheme((current) => toggleTheme(current))}
        >
          {theme === "dark" ? "Light" : "Dark"}
        </button>
        {user ? (
          <NotificationCenter
            items={alerts}
            count={alertCount}
            membershipActive={user.membershipActive}
            onDismiss={(id) => void dismiss(id)}
            onDismissAll={() => void dismissAll()}
            error={alertError}
          />
        ) : (
          <Link className="royal-icon-btn" to="/login" aria-label="Notifications">
            <IconBell />
          </Link>
        )}
        {user?.isAdmin ? (
          <Link className="royal-admin-pill" to="/admin" aria-label="Owner Command Center">
            <span className="royal-admin-pill-full">Command Center</span>
            <span className="royal-admin-pill-short">Admin</span>
          </Link>
        ) : null}
        {user ? (
          <Link
            className={`royal-account${user.isAdmin ? " royal-account-owner" : ""}`}
            to="/profile"
            aria-label={user.name}
            title={user.name}
          >
            <span className="royal-account-full royal-account-name">{user.name}</span>
            <span className="royal-account-short royal-account-name">{user.isAdmin ? firstName || initials : user.name}</span>
          </Link>
        ) : loading ? (
          <span className="royal-account" aria-live="polite">Restoring…</span>
        ) : (
          <Link className="royal-account" to="/login">Sign in</Link>
        )}
      </div>
      <BunnyOpsDrawer open={opsOpen} onClose={() => setOpsOpen(false)} />
    </header>
  );
}
