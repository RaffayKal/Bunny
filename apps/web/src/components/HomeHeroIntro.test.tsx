import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  HOME_HERO_EXPLANATION,
  HOME_HERO_OFFER,
  HOME_HERO_TITLE,
  HomeHeroActions,
  HomeHeroIntro,
  HomeProtectStrip,
} from "./HomeHeroIntro";

function render(node: ReturnType<typeof createElement>) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, node));
}

describe("homepage hero", () => {
  it("renders the original headline, offer line, action buttons, and Protected Payments strip", () => {
    const html = [
      render(createElement(HomeHeroIntro)),
      render(createElement(HomeHeroActions)),
      render(createElement(HomeProtectStrip)),
    ].join("");

    expect(html).toContain(HOME_HERO_TITLE);
    expect(html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ")).toContain(HOME_HERO_OFFER);
    expect(html).toContain("Post jobs for free. Find work for free.");
    expect(html).toContain("Only $0.99/month when you&#x27;re ready to connect.");
    expect(html).toContain(HOME_HERO_EXPLANATION);
    expect(HOME_HERO_OFFER).toBe(
      "Post jobs for free. Find work for free. Only $0.99/month when you're ready to connect.",
    );
    expect(html).toContain("Post a job");
    expect(html).toContain('href="/custom-requests/new"');
    expect(html).toContain("Sell an item");
    expect(html).toContain('href="/marketplace/sell"');
    expect(html).toContain("Open Dating");
    expect(html).toContain('href="/dating"');
    expect(html).toContain("How Bunny protects you");
    expect(html).toContain("$0 job fees · $0 lead fees · $0 seller fees · No minimum hours");
    expect(html).toContain("Protected payments: Book &amp; hold funds → 4-digit arrival PIN check-in → Completion photo proof → Release on approval (or dispute freeze for review).");
    expect(html).not.toContain("non-sexual");
  });
});
