export const LOCATION_LAT_KEY = "bunny_lat";
export const LOCATION_LNG_KEY = "bunny_lng";
export const LOCATION_RADIUS_KEY = "bunny_radius";
export const LOCATION_ENABLED_KEY = "bunny_location_on";

function readFrom(storage: Storage | undefined, key: string) {
  try {
    return storage?.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeTo(storage: Storage | undefined, key: string, value: string) {
  try {
    if (!storage) return;
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function storages() {
  const list: Storage[] = [];
  try {
    if (typeof localStorage !== "undefined") list.push(localStorage);
  } catch {
    /* ignore */
  }
  try {
    if (typeof sessionStorage !== "undefined") list.push(sessionStorage);
  } catch {
    /* ignore */
  }
  return list;
}

export function readStored(key: string) {
  for (const storage of storages()) {
    const value = readFrom(storage, key);
    if (value) return value;
  }
  return "";
}

export function readStoredNumber(key: string) {
  const raw = readStored(key);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function writeStored(key: string, value: string) {
  for (const storage of storages()) writeTo(storage, key, value);
}

export function readLocationEnabled(): boolean | null {
  const raw = readStored(LOCATION_ENABLED_KEY);
  if (raw === "1") return true;
  if (raw === "0") return false;
  return null;
}

export function writeLocationEnabled(enabled: boolean) {
  writeStored(LOCATION_ENABLED_KEY, enabled ? "1" : "0");
}

export function readStoredCoords() {
  const latitude = readStoredNumber(LOCATION_LAT_KEY);
  const longitude = readStoredNumber(LOCATION_LNG_KEY);
  if (latitude == null || longitude == null) return null;
  return { latitude, longitude };
}

export function writeStoredCoords(coords: { latitude: number; longitude: number } | null) {
  writeStored(LOCATION_LAT_KEY, coords ? String(coords.latitude) : "");
  writeStored(LOCATION_LNG_KEY, coords ? String(coords.longitude) : "");
}

export function clearStoredLocation() {
  writeStoredCoords(null);
  writeStored(LOCATION_RADIUS_KEY, "");
  writeLocationEnabled(false);
}
