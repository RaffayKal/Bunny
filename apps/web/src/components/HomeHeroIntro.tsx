import { Link } from "react-router-dom";

export const HOME_HERO_TITLE = "Bunny — Need someone?";
export const HOME_HERO_OFFER =
  "Post jobs for free. Find work for free. Only $0.99/month when you're ready to connect.";
export const HOME_HERO_EXPLANATION =
  "Hire local or remote help, buy and sell with $0 fees, or meet someone new — worldwide, flat $0.99/mo.";

export function HomeHeroIntro() {
  return (
    <section className="royal-hero-intro" aria-labelledby="home-hero-title">
      <h1 id="home-hero-title">{HOME_HERO_TITLE}</h1>
      <p className="royal-hero-offer">
        <span>Post jobs for free. Find work for free.</span>{" "}
        <span>Only $0.99/month when you're ready to connect.</span>
      </p>
      <p className="royal-hero-explain">{HOME_HERO_EXPLANATION}</p>
    </section>
  );
}

export function HomeHeroActions() {
  return (
    <nav className="royal-hero-actions" aria-label="Get started on Bunny">
      <Link className="royal-cta" to="/custom-requests/new">Post a job</Link>
      <Link className="royal-cta" to="/marketplace/sell">Sell an item</Link>
      <Link className="royal-cta" to="/dating">Open Dating</Link>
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
