import { Link } from "react-router-dom";

export const HOME_HERO_TITLE = "Bunny — Need someone?";
export const HOME_HERO_OFFER =
  "Post jobs for free. Find work for free. Only $0.99/month when you're ready to connect.";
export const HOME_HERO_EXPLANATION =
  "Hire local or remote help, buy and sell with $0 fees, or meet someone new — worldwide, flat $0.99/mo.";
export const HOME_HERO_EXPLANATION_PHASE1 =
  "Hire local or remote help, or buy and sell with $0 fees — worldwide, flat $0.99/mo.";

export function homeHeroExplanation(datingEnabled = false) {
  return datingEnabled ? HOME_HERO_EXPLANATION : HOME_HERO_EXPLANATION_PHASE1;
}

export function HomeHeroIntro({ datingEnabled = false }: { datingEnabled?: boolean }) {
  return (
    <section className="royal-hero-intro" aria-labelledby="home-hero-title">
      <h1 id="home-hero-title">{HOME_HERO_TITLE}</h1>
      <p className="royal-hero-offer">
        <span>Post jobs for free. Find work for free.</span>{" "}
        <span>Only $0.99/month when you're ready to connect.</span>
      </p>
      <p className="royal-hero-explain">{homeHeroExplanation(datingEnabled)}</p>
    </section>
  );
}

export function HomeHeroActions({ datingEnabled = false }: { datingEnabled?: boolean }) {
  return (
    <nav className="royal-hero-actions" aria-label="Get started on Bunny">
      <Link className="royal-cta" to="/custom-requests/new">Post a job</Link>
      <Link className="royal-cta" to="/marketplace/sell">Sell an item</Link>
      {datingEnabled ? <Link className="royal-cta" to="/dating">Open Dating</Link> : null}
    </nav>
  );
}

export function HomeProtectStrip() {
  return (
    <section className="royal-protect" aria-label="How Bunny protects you">
      <h2>How Bunny protects you</h2>
      <p className="royal-protect-fees">$0 job fees · $0 lead fees · $0 seller fees · No minimum hours</p>
      <p className="royal-protect-flow">
        Protected payments: Book & hold funds → 4-digit arrival PIN check-in → Completion photo proof → Release on approval (or dispute freeze for review).
      </p>
    </section>
  );
}

export function HomeCrests({ datingEnabled = false }: { datingEnabled?: boolean }) {
  return (
    <section
      className={`royal-crests${datingEnabled ? "" : " royal-crests-two"}`}
      aria-label="Bunny services"
    >
      <Link className="royal-crest" to="/job-board">
        <img src="/ornaments/crest-jobs.png" alt="" />
        <span>Jobs</span>
      </Link>
      <Link className="royal-crest" to="/marketplace">
        <img src="/ornaments/crest-marketplace.png" alt="" />
        <span>Marketplace</span>
      </Link>
      {datingEnabled ? (
        <Link className="royal-crest" to="/dating">
          <img src="/ornaments/crest-dating.png" alt="" />
          <span>Dating</span>
        </Link>
      ) : null}
    </section>
  );
}
