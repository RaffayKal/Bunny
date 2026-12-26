import { describe, expect, it } from "vitest";
import { appendGeoParams } from "./geo";
import { radiusLocationNotice } from "./location";

describe("location query params", () => {
  it("sends radius only when coordinates are present", () => {
    const withCoords = appendGeoParams(new URLSearchParams(), {
      latitude: 39.2721,
      longitude: -76.7319,
      radiusMiles: 10,
    });
    expect(withCoords.get("lat")).toBe("39.2721");
    expect(withCoords.get("lng")).toBe("-76.7319");
    expect(withCoords.get("radiusMiles")).toBe("10");

    const radiusOnly = appendGeoParams(new URLSearchParams(), { radiusMiles: 10 });
    expect(radiusOnly.get("radiusMiles")).toBeNull();
    expect(radiusOnly.get("lat")).toBeNull();
  });

  it("explains that a radius needs Use my location", () => {
    expect(radiusLocationNotice(10)).toBe("Turn on Use my location to filter within 10 miles");
    expect(radiusLocationNotice(5)).toBe("Turn on Use my location to filter within 5 miles");
    expect(radiusLocationNotice(100)).toBe("Turn on Use my location to filter within 100 miles");
  });
});
