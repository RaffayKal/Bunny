import { describe, expect, it } from "vitest";
import { haversineMiles } from "@bunny/shared";
import { geocodePlace, normalizeUsZip, resolvePlacePoint } from "../src/lib/geocode.ts";
import { applyDistance, parseViewerGeo, pointFromRecord } from "../src/lib/geo.ts";

const catonsville = { latitude: 39.2721, longitude: -76.7319 };

describe("offline place geocoding", () => {
  it("resolves Catonsville and Kenner ZIP codes to opposite sides of the country", () => {
    expect(normalizeUsZip("21228-1234")).toBe("21228");
    const md = geocodePlace({ postalCode: "21228", city: "Catonsville", country: "US" });
    const la = geocodePlace({ postalCode: "70062", city: "Kenner", country: "US" });
    expect(md).not.toBeNull();
    expect(la).not.toBeNull();
    expect(haversineMiles(catonsville, md!)).toBeLessThan(5);
    expect(haversineMiles(catonsville, la!)).toBeGreaterThan(900);
  });

  it("falls back to a unique US city when GPS and ZIP are missing", () => {
    const kenner = geocodePlace({ city: "Kenner", country: "US" });
    expect(kenner).not.toBeNull();
    expect(haversineMiles(catonsville, kenner!)).toBeGreaterThan(900);
  });

  it("prefers saved GPS over ZIP lookup", () => {
    const point = resolvePlacePoint({
      latitude: 39.2721,
      longitude: -76.7319,
      postalCode: "70062",
      city: "Kenner",
      country: "US",
    });
    expect(point).toEqual({ latitude: 39.2721, longitude: -76.7319 });
  });

  it("never lets unknown coordinates pass a strict radius filter", () => {
    const viewer = parseViewerGeo({ lat: catonsville.latitude, lng: catonsville.longitude, radiusMiles: 10 });
    const ranked = applyDistance(
      [
        { id: "near", postalCode: "21228", city: "Catonsville", country: "US", latitude: null, longitude: null },
        { id: "far", postalCode: "70062", city: "Kenner", country: "US", latitude: null, longitude: null },
        { id: "unknown", postalCode: "", city: "", country: "US", latitude: null, longitude: null },
      ],
      viewer,
      (item) => pointFromRecord(item),
    );
    expect(ranked.map((item) => item.id)).toEqual(["near"]);
  });
});
