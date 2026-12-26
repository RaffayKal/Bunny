import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { countryByCode } from "@bunny/shared";

type LocationState = {
  country: string;
  city: string;
  setCountry: (value: string) => void;
  setCity: (value: string) => void;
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

export function LocationProvider({ children }: { children: ReactNode }) {
  const [country, setCountryState] = useState(() => readStored("bunny_country"));
  const [city, setCityState] = useState(() => readStored("bunny_city"));

  const value = useMemo<LocationState>(() => {
    const countryName = country ? countryByCode(country)?.name || country : "";
    return {
      country,
      city,
      setCountry: (next) => {
        setCountryState(next);
        try {
          sessionStorage.setItem("bunny_country", next);
        } catch {
          /* ignore */
        }
      },
      setCity: (next) => {
        setCityState(next);
        try {
          sessionStorage.setItem("bunny_city", next);
        } catch {
          /* ignore */
        }
      },
      locationText: [city, countryName].filter(Boolean).join(", "),
      locationTrigger: city || countryName || "Worldwide",
    };
  }, [city, country]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useRoyalLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useRoyalLocation must be used within LocationProvider");
  return value;
}
