import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { countryByCode } from "@bunny/shared";
import { api, getToken } from "./api";
import { requestBrowserLocation } from "./geo";

type LocationState = {
  country: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  radiusMiles: number | null;
  locating: boolean;
  locationError: string;
  setCountry: (value: string) => void;
  setCity: (value: string) => void;
  setRadiusMiles: (value: number | null) => void;
  locate: () => Promise<void>;
  locationText: string;
  locationTrigger: string;
};

const LocationContext = createContext<LocationState | null>(null);

function readStored(key: string) {
  try {
    return sessionStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function readStoredNumber(key: string) {
  const raw = readStored(key);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function writeStored(key: string, value: string) {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [country, setCountryState] = useState(() => readStored("bunny_country"));
  const [city, setCityState] = useState(() => readStored("bunny_city"));
  const [latitude, setLatitude] = useState<number | null>(() => readStoredNumber("bunny_lat"));
  const [longitude, setLongitude] = useState<number | null>(() => readStoredNumber("bunny_lng"));
  const [radiusMiles, setRadiusState] = useState<number | null>(() => readStoredNumber("bunny_radius"));
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");

  const value = useMemo<LocationState>(() => {
    const countryName = country ? countryByCode(country)?.name || country : "";
    return {
      country,
      city,
      latitude,
      longitude,
      radiusMiles,
      locating,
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
        writeStored("bunny_radius", next ? String(next) : "");
      },
      locate: async () => {
        setLocating(true);
        setLocationError("");
        try {
          const coords = await requestBrowserLocation();
          setLatitude(coords.latitude);
          setLongitude(coords.longitude);
          writeStored("bunny_lat", String(coords.latitude));
          writeStored("bunny_lng", String(coords.longitude));
          if (getToken()) {
            await api("/api/users/me", {
              method: "PATCH",
              body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude }),
            }).catch(() => undefined);
          }
        } catch (error) {
          setLocationError(error instanceof Error ? error.message : "Could not read your location");
        } finally {
          setLocating(false);
        }
      },
      locationText: [city, countryName].filter(Boolean).join(", "),
      locationTrigger: city || countryName || (latitude != null ? "Near me" : "Worldwide"),
    };
  }, [city, country, latitude, longitude, radiusMiles, locating, locationError]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useRoyalLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useRoyalLocation must be used within LocationProvider");
  return value;
}
