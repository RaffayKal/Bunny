import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  HOME_HERO_EXPLANATION,
  HOME_HERO_TITLE,
  HomeHeroActions,
  HomeHeroIntro,
  HomeProtectStrip,
} from "./HomeHeroIntro";

function render(node: ReturnType<typeof createElement>) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, node));
}

describe("homepage hero", () => {
  it("renders the explanation line, action buttons, and Protected Payments strip", () => {
    const html = [
      render(createElement(HomeHeroIntro)),
      render(createElement(HomeHeroActions)),
      render(createElement(HomeProtectStrip)),
    ].join("");

    expect(html).toContain(HOME_HERO_TITLE);
    expect(html).toContain(HOME_HERO_EXPLANATION);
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
