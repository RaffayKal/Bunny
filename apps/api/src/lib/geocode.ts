import type { GeoPoint } from "@bunny/shared";
import { parseGeoPoint } from "@bunny/shared";
import usCityCentroids from "../data/usCityCentroids.json" with { type: "json" };
import usZipCentroids from "../data/usZipCentroids.json" with { type: "json" };

type CoordPair = [number, number];

const ZIP_CENTROIDS = usZipCentroids as unknown as Record<string, CoordPair>;
const CITY_CENTROIDS = usCityCentroids as unknown as {
  byCityState: Record<string, CoordPair>;
  uniqueByCity: Record<string, CoordPair>;
};

const WORLD_CITY_CENTROIDS: Record<string, CoordPair> = {
  "london|gb": [51.5074, -0.1278],
  "manchester|gb": [53.4808, -2.2426],
  "edinburgh|gb": [55.9533, -3.1883],
  "toronto|ca": [43.6532, -79.3832],
  "vancouver|ca": [49.2827, -123.1207],
  "montreal|ca": [45.5019, -73.5674],
  "lagos|ng": [6.5244, 3.3792],
  "abuja|ng": [9.0765, 7.3986],
  "zurich|ch": [47.3769, 8.5417],
  "geneva|ch": [46.2044, 6.1432],
  "sydney|au": [-33.8688, 151.2093],
  "melbourne|au": [-37.8136, 144.9631],
  "auckland|nz": [-36.8509, 174.7645],
  "dublin|ie": [53.3498, -6.2603],
  "paris|fr": [48.8566, 2.3522],
  "berlin|de": [52.52, 13.405],
  "madrid|es": [40.4168, -3.7038],
  "rome|it": [41.9028, 12.4964],
  "amsterdam|nl": [52.3676, 4.9041],
  "mumbai|in": [19.076, 72.8777],
  "delhi|in": [28.6139, 77.209],
  "singapore|sg": [1.3521, 103.8198],
  "tokyo|jp": [35.6762, 139.6503],
  "sao paulo|br": [-23.5558, -46.6396],
  "mexico city|mx": [19.4326, -99.1332],
  "dubai|ae": [25.2048, 55.2708],
  "cape town|za": [-33.9249, 18.4241],
};

export type PlaceRecord = {
  latitude?: number | null;
  longitude?: number | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
  state?: string | null;
  county?: string | null;
};

function pairToPoint(pair: CoordPair | undefined): GeoPoint | null {
  if (!pair) return null;
  return parseGeoPoint(pair[0], pair[1]);
}

export function normalizeUsZip(postalCode?: string | null) {
  const digits = String(postalCode || "").replace(/\D/g, "");
  if (digits.length < 5) return "";
  return digits.slice(0, 5);
}

function normalizePlaceName(value?: string | null) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function usStateFromCountyOrState(state?: string | null, county?: string | null) {
  const rawState = String(state || "").trim();
  if (/^[A-Za-z]{2}$/.test(rawState)) return rawState.toLowerCase();
  const countyText = String(county || "");
  const match = countyText.match(/\b([A-Z]{2})\b/);
  return match ? match[1].toLowerCase() : "";
}

export function geocodePlace(place: PlaceRecord | null | undefined): GeoPoint | null {
  if (!place) return null;
  const country = String(place.country || "US").trim().toUpperCase() || "US";
  if (country === "US") {
    const zip = normalizeUsZip(place.postalCode);
    const zipPoint = zip ? pairToPoint(ZIP_CENTROIDS[zip]) : null;
    if (zipPoint) return zipPoint;
  }

  const city = normalizePlaceName(place.city);
  if (!city) return null;
  const state = usStateFromCountyOrState(place.state, place.county);
  if (country === "US" && state) {
    const cityState = pairToPoint(CITY_CENTROIDS.byCityState[`${city}|${state}`]);
    if (cityState) return cityState;
  }
  if (country === "US") {
    const uniqueCity = pairToPoint(CITY_CENTROIDS.uniqueByCity[city]);
    if (uniqueCity) return uniqueCity;
  }
  return pairToPoint(WORLD_CITY_CENTROIDS[`${city}|${country.toLowerCase()}`]);
}

export function resolvePlacePoint(place: PlaceRecord | null | undefined): GeoPoint | null {
  if (!place) return null;
  return parseGeoPoint(place.latitude, place.longitude) || geocodePlace(place);
}

export function coordinatesForPlace(place: PlaceRecord): { latitude: number | null; longitude: number | null } {
  const point = resolvePlacePoint(place);
  return {
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
  };
}
