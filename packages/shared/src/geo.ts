export const DISTANCE_RADIUS_MILES = [5, 10, 25, 50, 100] as const;
export type DistanceRadiusMiles = (typeof DISTANCE_RADIUS_MILES)[number];

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export function isValidLatitude(value: number) {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number) {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

export function parseCoordinate(value: unknown, kind: "latitude" | "longitude") {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (kind === "latitude" ? !isValidLatitude(parsed) : !isValidLongitude(parsed)) return null;
  return parsed;
}

export function parseGeoPoint(latitude: unknown, longitude: unknown): GeoPoint | null {
  const lat = parseCoordinate(latitude, "latitude");
  const lng = parseCoordinate(longitude, "longitude");
  if (lat == null || lng == null) return null;
  return { latitude: lat, longitude: lng };
}

export function haversineMiles(from: GeoPoint, to: GeoPoint) {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const earthMiles = 3958.8;
  const dLat = toRad(to.latitude - from.latitude);
  const dLng = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthMiles * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function roundDistanceMiles(miles: number) {
  if (!Number.isFinite(miles) || miles < 0) return 0;
  if (miles < 10) return Math.round(miles * 10) / 10;
  return Math.round(miles);
}

export function formatDistanceMiles(miles: number | null | undefined) {
  if (miles == null || !Number.isFinite(miles)) return "";
  if (miles < 1) return "< 1 mi away";
  const rounded = roundDistanceMiles(miles);
  return `~${rounded} mi away`;
}

export function parseRadiusMiles(value: unknown) {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function distanceForPoint(viewer: GeoPoint | null | undefined, point: GeoPoint | null | undefined) {
  if (!viewer || !point) return null;
  return roundDistanceMiles(haversineMiles(viewer, point));
}

export function sortByClosest<T>(
  items: T[],
  distanceOf: (item: T) => number | null | undefined,
) {
  return [...items].sort((a, b) => {
    const aDistance = distanceOf(a);
    const bDistance = distanceOf(b);
    const aHas = aDistance != null && Number.isFinite(aDistance);
    const bHas = bDistance != null && Number.isFinite(bDistance);
    if (aHas && bHas) return (aDistance as number) - (bDistance as number);
    if (aHas) return -1;
    if (bHas) return 1;
    return 0;
  });
}
