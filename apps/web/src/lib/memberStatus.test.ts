import { describe, expect, it } from "vitest";
import { memberAccountStatusLabel, memberRestrictionLabel } from "./memberStatus";

describe("member status label", () => {
  it("shows Banned ahead of Suspended when a ban also suspends the account", () => {
    expect(memberRestrictionLabel({ banned: true, suspended: true })).toBe("Banned");
    expect(memberAccountStatusLabel({ banned: true, suspended: true, membershipStatus: "active" })).toBe("Banned");
  });

  it("shows Suspended when the account is suspended and not banned", () => {
    expect(memberRestrictionLabel({ banned: false, suspended: true })).toBe("Suspended");
  });

  it("falls back to membership status for unrestricted accounts", () => {
    expect(memberRestrictionLabel({ banned: false, suspended: false })).toBeNull();
    expect(memberAccountStatusLabel({ membershipStatus: "active" })).toBe("active");
  });
});
