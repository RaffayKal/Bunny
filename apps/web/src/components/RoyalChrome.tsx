import type { ReactNode } from "react";
import { CardCorner, DividerGem } from "./Ornaments";

export function RoyalPageCrest({
  crest,
  title,
  subtitle,
  action,
}: {
  crest: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="royal-page-crest">
      <img src={crest} alt="" />
      <h1>{title}</h1>
      {subtitle ? <p className="muted">{subtitle}</p> : null}
      {action}
      <div className="royal-divider" aria-hidden="true">
        <DividerGem />
      </div>
    </header>
  );
}

export function RoyalCorners() {
  return (
    <>
      <CardCorner className="royal-listing-corner left" />
      <CardCorner className="royal-listing-corner right" />
    </>
  );
}

export function RoyalMember({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
  return (
    <span className="royal-avatar">
      <span className="royal-avatar-fallback">{initials || "B"}</span>
      <img className="royal-avatar-ring" src="/ornaments/avatar-ring.png" alt="" />
    </span>
  );
}

export function RoyalHeartSave({
  saved,
  onClick,
  label,
}: {
  saved: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`royal-heart-save ${saved ? "saved" : ""}`}
      aria-label={label}
      aria-pressed={saved}
      onClick={onClick}
    >
      <img src="/ornaments/heart-crest.png" alt="" />
    </button>
  );
}

export function RoyalSanctuary({ children }: { children: ReactNode }) {
  return (
    <div className="royal-sanctuary">
      <div className="royal-sanctuary-crown">
        <img src="/ornaments/crown-arch.png" alt="" />
        <p className="royal-wordmark">BUNNY</p>
      </div>
      <div className="royal-sanctuary-card">
        <CardCorner className="royal-sanctuary-corner tl" />
        <CardCorner className="royal-sanctuary-corner tr" />
        <CardCorner className="royal-sanctuary-corner bl" />
        <CardCorner className="royal-sanctuary-corner br" />
        {children}
      </div>
    </div>
  );
}
