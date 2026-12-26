import {
  distanceForPoint,
  parseCoordinate,
  parseGeoPoint,
  parseRadiusMiles,
  sortByClosest,
  type GeoPoint,
} from "@bunny/shared";
import { coordinatesForPlace, resolvePlacePoint, type PlaceRecord } from "./geocode.js";
import { HttpError } from "./http.js";

export type ViewerGeo = {
  point: GeoPoint | null;
  radiusMiles: number | null;
};

export function parseOptionalGeoInput(latitude: unknown, longitude: unknown) {
  const latMissing = latitude == null || latitude === "";
  const lngMissing = longitude == null || longitude === "";
  if (latMissing && lngMissing) return { latitude: null as number | null, longitude: null as number | null };
  const lat = parseCoordinate(latitude, "latitude");
  const lng = parseCoordinate(longitude, "longitude");
  if (lat == null || lng == null) {
    throw new HttpError(400, "Latitude must be between -90 and 90 and longitude must be between -180 and 180");
  }
  return { latitude: lat, longitude: lng };
}

export function parseViewerGeo(query: Record<string, unknown>): ViewerGeo {
  const latRaw = query.lat ?? query.latitude;
  const lngRaw = query.lng ?? query.longitude;
  const latMissing = latRaw == null || latRaw === "";
  const lngMissing = lngRaw == null || lngRaw === "";
  const radiusMiles = parseRadiusMiles(query.radiusMiles);
  if (query.radiusMiles != null && query.radiusMiles !== "" && radiusMiles == null) {
    throw new HttpError(400, "radiusMiles must be a positive number");
  }
  if (latMissing && lngMissing) {
    if (radiusMiles) {
      throw new HttpError(400, "Turn on Use my location to filter by distance");
    }
    return { point: null, radiusMiles: null };
  }
  const point = parseGeoPoint(latRaw, lngRaw);
  if (!point) {
    throw new HttpError(400, "lat must be between -90 and 90 and lng must be between -180 and 180");
  }
  return { point, radiusMiles };
}

export function pointFromRecord(record: PlaceRecord | null | undefined) {
  return resolvePlacePoint(record);
}

export function storedCoordinates(place: PlaceRecord) {
  return coordinatesForPlace(place);
}

export function applyDistance<T>(
  items: T[],
  viewer: ViewerGeo,
  pointOf: (item: T) => GeoPoint | null,
): Array<T & { distanceMiles: number | null }> {
  const withDistance = items.map((item) => ({
    ...item,
    distanceMiles: distanceForPoint(viewer.point, pointOf(item)),
  }));
  const filtered =
    viewer.point && viewer.radiusMiles
      ? withDistance.filter((item) => item.distanceMiles != null && item.distanceMiles <= viewer.radiusMiles!)
      : withDistance;
  if (!viewer.point) return filtered;
  return sortByClosest(filtered, (item) => item.distanceMiles);
}

export function publicHasCoordinates(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  if (Array.isArray(payload)) return payload.some(publicHasCoordinates);
  const record = payload as Record<string, unknown>;
  if ("latitude" in record || "longitude" in record) return true;
  return Object.values(record).some(publicHasCoordinates);
}
