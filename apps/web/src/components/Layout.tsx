import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { setDocumentTitle, titleForPath } from "../lib/documentTitle";
import { useMembershipPrice } from "../lib/membershipPrice";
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
  const [banner, setBanner] = useState("");
  const accountDeleted = params.get("accountDeleted") === "1";
  const datingRoute = isDatingPath(location.pathname);
  const homeRoute = location.pathname === "/";

  useEffect(() => {
    if (location.pathname.startsWith("/categories/") && location.pathname !== "/categories/dating") return;
    setDocumentTitle(titleForPath(location.pathname));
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
    <div className={`${datingRoute ? "shell dating-shell" : "shell"} royal-route has-tabbar${homeRoute ? " home-route" : ""}`}>
      {banner ? <div className="banner">{banner}</div> : null}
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
        <NavLink to="/dating">
          <IconMessages />
          <span>Messages</span>
        </NavLink>
        <NavLink to={user ? "/profile" : "/login"}>
          <IconProfile />
          <span>Profile</span>
        </NavLink>
      </nav>
    </div>
  );
}
