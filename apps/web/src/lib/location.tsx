import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { countryByCode } from "@bunny/shared";
import { api, getToken } from "./api";
import { useAuth } from "./auth";
import { requestBrowserLocation, type BrowserGeo } from "./geo";
import {
  LOCATION_RADIUS_KEY,
  clearStoredLocation,
  readLocationEnabled,
  readStored,
  readStoredCoords,
  readStoredNumber,
  writeLocationEnabled,
  writeStored,
  writeStoredCoords,
} from "./locationStorage";

type LocationState = {
  country: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  radiusMiles: number | null;
  locating: boolean;
  locationEnabled: boolean;
  locationError: string;
  setCountry: (value: string) => void;
  setCity: (value: string) => void;
  setRadiusMiles: (value: number | null) => void;
  locate: () => Promise<void>;
  disableLocation: () => Promise<void>;
  toggleLocation: () => Promise<void>;
  locationText: string;
  locationTrigger: string;
};

const LocationContext = createContext<LocationState | null>(null);

async function persistUserLocation(coords: BrowserGeo | null) {
  if (!getToken()) return;
  await api("/api/users/me/location", {
    method: "PATCH",
    body: JSON.stringify(
      coords
        ? { latitude: coords.latitude, longitude: coords.longitude, enabled: true }
        : { latitude: null, longitude: null, enabled: false },
    ),
  });
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const storedEnabled = readLocationEnabled();
  const storedCoords = storedEnabled === false ? null : readStoredCoords();
  const [country, setCountryState] = useState(() => readStored("bunny_country"));
  const [city, setCityState] = useState(() => readStored("bunny_city"));
  const [latitude, setLatitude] = useState<number | null>(() => storedCoords?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(() => storedCoords?.longitude ?? null);
  const [radiusMiles, setRadiusState] = useState<number | null>(() =>
    storedCoords ? readStoredNumber(LOCATION_RADIUS_KEY) : null,
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const lastCoordsRef = useRef<BrowserGeo | null>(storedCoords);
  const locatingRef = useRef(false);

  function applyCoords(coords: BrowserGeo) {
    lastCoordsRef.current = coords;
    setLatitude(coords.latitude);
    setLongitude(coords.longitude);
    writeStoredCoords(coords);
    writeLocationEnabled(true);
  }

  function clearClientLocation() {
    setLatitude(null);
    setLongitude(null);
    setRadiusState(null);
    clearStoredLocation();
  }

  useEffect(() => {
    if (!user?.id) return;
    if (readLocationEnabled() === false) return;
    if (latitude != null && longitude != null) return;
    let cancelled = false;
    void api<{ latitude: number | null; longitude: number | null; enabled: boolean }>("/api/users/me/location")
      .then((data) => {
        if (cancelled || readLocationEnabled() === false) return;
        if (data.enabled && data.latitude != null && data.longitude != null) {
          applyCoords({ latitude: data.latitude, longitude: data.longitude });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id, latitude, longitude]);

  const value = useMemo<LocationState>(() => {
    const countryName = country ? countryByCode(country)?.name || country : "";
    const locationEnabled = latitude != null && longitude != null;

    async function locate() {
      if (locatingRef.current) return;
      locatingRef.current = true;
      setLocating(true);
      setLocationError("");
      try {
        const coords = lastCoordsRef.current ?? (await requestBrowserLocation());
        applyCoords(coords);
        await persistUserLocation(coords).catch(() => undefined);
      } catch (error) {
        clearClientLocation();
        setLocationError(error instanceof Error ? error.message : "Could not read your location");
      } finally {
        locatingRef.current = false;
        setLocating(false);
      }
    }

    async function disableLocation() {
      setLocationError("");
      clearClientLocation();
      try {
        await persistUserLocation(null);
      } catch (error) {
        setLocationError(error instanceof Error ? error.message : "Location is off on this device");
      }
    }

    return {
      country,
      city,
      latitude,
      longitude,
      radiusMiles,
      locating,
      locationEnabled,
      locationError,
      setCountry: (next) => {
        setCountryState(next);
        writeStored("bunny_country", next);
      },
      setCity: (next) => {
        setCityState(next);
        writeStored("bunny_city", next);
      },
      setRadiusMiles: (next) => {
        setRadiusState(next);
        writeStored(LOCATION_RADIUS_KEY, next ? String(next) : "");
      },
      locate,
      disableLocation,
      toggleLocation: async () => {
        if (locationEnabled) await disableLocation();
        else await locate();
      },
      locationText: [city, countryName].filter(Boolean).join(", "),
      locationTrigger: city || countryName || (locationEnabled ? "Near me" : "Worldwide"),
    };
  }, [city, country, latitude, longitude, radiusMiles, locating, locationError]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useRoyalLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useRoyalLocation must be used within LocationProvider");
  return value;
}
