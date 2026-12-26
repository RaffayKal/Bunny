import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatingMasterSwitch, datingSwitchHelper, datingSwitchStatus } from "./DatingMasterSwitch";

describe("Dating visibility switch", () => {
  it("labels the shown and hidden Phase 1 / Phase 3 states clearly", () => {
    expect(datingSwitchStatus(true)).toBe("Dating is SHOWN (Phase 3)");
    expect(datingSwitchStatus(false)).toBe("Dating is HIDDEN (Phase 1)");
    expect(datingSwitchHelper(false)).toContain("/api/dating/*");
    expect(datingSwitchHelper(false)).toContain("every Dating profile and record is preserved");
    expect(datingSwitchHelper(true)).toContain("no code deploy");
  });

  it("renders a prominent Show/Hide Dating switch for Controls", () => {
    const off = renderToStaticMarkup(createElement(DatingMasterSwitch, { enabled: false, onToggle: () => undefined }));
    expect(off).toContain("Dating is HIDDEN (Phase 1)");
    expect(off).toContain('role="switch"');
    expect(off).toContain('aria-checked="false"');
    expect(off).toContain("HIDDEN");

    const on = renderToStaticMarkup(createElement(DatingMasterSwitch, { enabled: true, onToggle: () => undefined }));
    expect(on).toContain("Dating is SHOWN (Phase 3)");
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain("SHOWN");
  });
});
