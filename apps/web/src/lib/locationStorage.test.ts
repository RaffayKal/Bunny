import { beforeEach, describe, expect, it } from "vitest";
import {
  LOCATION_ENABLED_KEY,
  LOCATION_LAT_KEY,
  LOCATION_LNG_KEY,
  LOCATION_RADIUS_KEY,
  clearStoredLocation,
  readLocationEnabled,
  readStoredCoords,
  writeLocationEnabled,
  writeStored,
  writeStoredCoords,
} from "./locationStorage";

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("location storage", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: memoryStorage(), configurable: true });
  });

  it("persists coords for signed-out visitors and clears them when location is turned off", () => {
    writeStoredCoords({ latitude: 30.2672, longitude: -97.7431 });
    writeLocationEnabled(true);
    writeStored(LOCATION_RADIUS_KEY, "25");
    expect(readStoredCoords()).toEqual({ latitude: 30.2672, longitude: -97.7431 });
    expect(readLocationEnabled()).toBe(true);

    clearStoredLocation();
    expect(readStoredCoords()).toBeNull();
    expect(readLocationEnabled()).toBe(false);
    expect(localStorage.getItem(LOCATION_LAT_KEY)).toBeNull();
    expect(localStorage.getItem(LOCATION_LNG_KEY)).toBeNull();
    expect(localStorage.getItem(LOCATION_RADIUS_KEY)).toBeNull();
    expect(localStorage.getItem(LOCATION_ENABLED_KEY)).toBe("0");
  });
});
