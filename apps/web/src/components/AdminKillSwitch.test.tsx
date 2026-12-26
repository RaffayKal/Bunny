import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminKillSwitch } from "./AdminKillSwitch";

describe("Admin kill switches", () => {
  it("uses checked = live polarity and a clear Live/Paused label", () => {
    const live = renderToStaticMarkup(
      createElement(AdminKillSwitch, {
        checked: true,
        status: "LIVE",
        tone: "live",
        title: "Dating activity is live",
        helper: "Pause new Dating profiles, likes, and matches.",
        onChange: () => undefined,
      }),
    );
    expect(live).toContain("checked");
    expect(live).toContain("LIVE");
    expect(live).toContain("Dating activity is live");

    const paused = renderToStaticMarkup(
      createElement(AdminKillSwitch, {
        checked: false,
        status: "PAUSED",
        tone: "paused",
        title: "Dating activity is paused",
        helper: "New profiles, likes, and matches are paused.",
        onChange: () => undefined,
      }),
    );
    expect(paused).not.toContain("checked");
    expect(paused).toContain("PAUSED");
  });
});
