import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { setDocumentTitle, titleForPath } from "../lib/documentTitle";
import { useMembershipPrice } from "../lib/membershipPrice";
import { usePlatformControls } from "../lib/platformControls";
import { IconHome, IconMessages, IconPost, IconProfile, IconSearch } from "./RoyalIcons";
import { RoyalTopbar } from "./RoyalTopbar";

function isDatingPath(pathname: string) {
  return pathname.startsWith("/dating") || pathname === "/categories/dating";
}

export function Layout() {
  const { user } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const { priceUsdWithTax } = useMembershipPrice();
  const { datingEnabled } = usePlatformControls();
  const [banner, setBanner] = useState("");
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const accountDeleted = params.get("accountDeleted") === "1";
  const datingRoute = isDatingPath(location.pathname);
  const homeRoute = location.pathname === "/";

  useEffect(() => {
    if (location.pathname.startsWith("/categories/") && location.pathname !== "/categories/dating") return;
    setDocumentTitle(titleForPath(location.pathname));
  }, [location.pathname]);

  useEffect(() => {
    const refresh = () => {
      void api<{ announcementBanner?: string; maintenanceMode?: boolean }>("/api/meta")
        .then((data) => {
          const nextBanner = data.announcementBanner || "";
          setBanner(nextBanner);
          setMaintenanceMode(Boolean(data.maintenanceMode));
          const dismissed = sessionStorage.getItem("bunny-announcement-dismissed");
          setBannerDismissed(Boolean(nextBanner) && dismissed === nextBanner);
        })
        .catch(() => {
          setBanner("");
          setMaintenanceMode(false);
        });
    };
    refresh();
    window.addEventListener("bunny-meta", refresh);
    window.addEventListener("bunny-data", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("bunny-meta", refresh);
      window.removeEventListener("bunny-data", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [location.pathname]);

  return (
    <div className={`${datingRoute ? "shell dating-shell" : "shell"} royal-route has-tabbar${homeRoute ? " home-route" : ""}`}>
      {banner && !bannerDismissed ? (
        <div className="royal-announcement-banner" role="status">
          <p>{banner}</p>
          <button
            type="button"
            className="royal-announcement-dismiss"
            aria-label="Dismiss announcement"
            onClick={() => {
              sessionStorage.setItem("bunny-announcement-dismissed", banner);
              setBannerDismissed(true);
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {maintenanceMode && !user?.isAdmin ? (
        <div className="royal-maintenance-banner" role="status">
          Bunny is temporarily paused for maintenance. You can still browse, and the owner will reopen writes soon.
        </div>
      ) : null}
      {maintenanceMode && user?.isAdmin ? (
        <div className="royal-maintenance-banner owner" role="status">
          Maintenance mode is on. Members cannot make changes until you turn it off in Command Center.
        </div>
      ) : null}
      <RoyalTopbar />
      {accountDeleted ? <div className="notice account-deleted-banner">Your Bunny account was deleted.</div> : null}
      <main className={datingRoute ? "page dating-page" : homeRoute ? "page home-main" : "page"}>
        <Outlet />
      </main>
      <footer className={datingRoute ? "footer dating-footer" : "footer"}>
        <p className="footer-brand">Bunny — Need someone? · {priceUsdWithTax} membership</p>
        <div className="footer-links">
          <Link to="/terms">Terms</Link>
          <Link to="/guidelines">Guidelines</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/safety">Safety</Link>
          <Link to="/partners">Advertise / Partners</Link>
        </div>
      </footer>
      <nav className="bottom-tabs" aria-label="Primary">
        <NavLink
          to="/"
          end
          className={() => (location.pathname === "/" && params.get("search") !== "1" ? "active" : "")}
        >
          <IconHome />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/?search=1"
          className={() => (location.pathname === "/" && params.get("search") === "1" ? "active" : "")}
        >
          <IconSearch />
          <span>Search</span>
        </NavLink>
        <NavLink to="/custom-requests/new">
          <IconPost />
          <span>Post</span>
        </NavLink>
        {datingEnabled ? (
          <NavLink to="/dating">
            <IconMessages />
            <span>Messages</span>
          </NavLink>
        ) : null}
        <NavLink to={user ? "/profile" : "/login"}>
          <IconProfile />
          <span>Profile</span>
        </NavLink>
      </nav>
    </div>
  );
}
