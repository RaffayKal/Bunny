import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { setDocumentTitle, titleForPath } from "../lib/documentTitle";
import { useMembershipPrice } from "../lib/membershipPrice";
import { NotificationCenter, useAvailabilityAlerts } from "./AvailabilityAlerts";
import { BunnyAssistant } from "./BunnyAssistant";

function isDatingPath(pathname: string) {
  return pathname.startsWith("/dating") || pathname === "/categories/dating";
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { priceUsdWithTax } = useMembershipPrice();
  const [banner, setBanner] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const accountDeleted = params.get("accountDeleted") === "1";
  const { count: alertCount, items: alerts, error: alertError, dismiss, dismissAll } = useAvailabilityAlerts();
  const jobAlertCount = alerts.filter((item) => item.type === "offer").length;
  const datingRoute = isDatingPath(location.pathname);

  useEffect(() => {
    if (location.pathname.startsWith("/categories/") && location.pathname !== "/categories/dating") return;
    setDocumentTitle(titleForPath(location.pathname));
  }, [location.pathname]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const refresh = () => {
      void api<{ announcementBanner?: string }>("/api/meta")
        .then((data) => setBanner(data.announcementBanner || ""))
        .catch(() => setBanner(""));
    };
    refresh();
    window.addEventListener("bunny-meta", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("bunny-meta", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [location.pathname]);

  return (
    <div className={`${datingRoute ? "shell dating-shell" : "shell"}${datingRoute ? "" : " has-assistant"} has-tabbar`}>
      {banner ? <div className="banner">{banner}</div> : null}
      <header className="topbar">
        <div className="brand-lockup">
          <NavLink to="/" className="brand">
            <span className="brand-mark">B</span>
            Bunny
          </NavLink>
          <span className="brand-tagline">Jobs & Dating</span>
          {datingRoute ? <NavLink to="/dating" className="nav-dating">Dating</NavLink> : null}
        </div>
        <nav className={`nav ${menuOpen ? "open" : ""}`}>
          <NavLink to="/" end>
            Categories{alertCount > 0 ? <span className="badge warn" style={{ marginLeft: 6 }}>{alertCount}</span> : null}
          </NavLink>
          <NavLink to="/dating" className="nav-dating-text">Dating</NavLink>
          <NavLink to="/marketplace">Marketplace</NavLink>
          <NavLink to="/job-board">
            Job Board{jobAlertCount > 0 ? <span className="badge warn" style={{ marginLeft: 6 }}>{jobAlertCount}</span> : null}
          </NavLink>
          <NavLink to="/custom-requests">
            Custom Requests{jobAlertCount > 0 ? <span className="badge warn" style={{ marginLeft: 6 }}>{jobAlertCount}</span> : null}
          </NavLink>
          <NavLink to="/membership">Membership</NavLink>
          {user && <NavLink to="/my-jobs">My bookings</NavLink>}
          {user && <NavLink to="/favorites">Favorites</NavLink>}
          {user && <NavLink to="/wallet">Wallet</NavLink>}
          {user?.isAdmin && <NavLink to="/admin">Command Center</NavLink>}
          {user ? (
            <>
              <NavLink to="/profile">{user.name}</NavLink>
              <NavLink to="/settings">Settings</NavLink>
              <button
                className="linkish"
                onClick={() => {
                  logout();
                  navigate("/");
                }}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login">Sign in</NavLink>
              <NavLink to="/signup">Join</NavLink>
            </>
          )}
          <NavLink to="/partners">Partners</NavLink>
        </nav>
        <div className="topbar-actions">
          {user ? (
            <NotificationCenter
              items={alerts}
              count={alertCount}
              membershipActive={user.membershipActive}
              onDismiss={(id) => void dismiss(id)}
              onDismissAll={() => void dismissAll()}
              error={alertError}
            />
          ) : null}
          <button className="menu-toggle" type="button" aria-label="Open menu" onClick={() => setMenuOpen((value) => !value)}>
            Menu
          </button>
        </div>
      </header>
      {accountDeleted ? <div className="notice account-deleted-banner">Your Bunny account was deleted.</div> : null}
      <main className={datingRoute ? "page dating-page" : "page"}>
        <Outlet />
      </main>
      <footer className={datingRoute ? "footer dating-footer" : "footer"}>
        Bunny — Need someone? · {priceUsdWithTax} membership
        <div>
          <Link to="/terms">Terms</Link>
          <Link to="/guidelines">Guidelines</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/safety">Safety</Link>
          <Link to="/partners">Advertise / Partners</Link>
        </div>
      </footer>
      <nav className="bottom-tabs" aria-label="Primary">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/dating">Dating</NavLink>
        <NavLink to="/marketplace">Market</NavLink>
        <NavLink to="/custom-requests">Requests</NavLink>
        <NavLink to={user ? "/settings" : "/login"}>{user ? "You" : "Join"}</NavLink>
      </nav>
      {datingRoute ? null : <BunnyAssistant />}
    </div>
  );
}
