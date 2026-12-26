import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BRAND_TAGLINE, RoyalShowpiece } from "./Ornaments";

describe("brand lockup", () => {
  it("shows Bunny with the Work. Shop. Connect. tagline", () => {
    const html = renderToStaticMarkup(createElement(RoyalShowpiece));

    expect(BRAND_TAGLINE).toBe("Work. Shop. Connect.");
    expect(html).toContain("BUNNY");
    expect(html).toContain("Work. Shop. Connect.");
    expect(html).not.toContain("Jobs &amp; Dating");
    expect(html).not.toContain("Jobs & Dating");
  });
});
