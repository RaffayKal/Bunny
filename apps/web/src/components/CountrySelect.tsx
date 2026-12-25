import { useEffect, useMemo, useRef, useState } from "react";
import { countryByCode, searchCountries } from "@bunny/shared";

export function CountrySelect({
  value,
  onChange,
  allowEmpty = false,
  emptyLabel = "All countries",
}: {
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = value ? countryByCode(value) : undefined;
  const matches = useMemo(() => searchCountries(query), [query]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  return (
    <div className="country-select" ref={rootRef}>
      <button
        type="button"
        className="country-select-button"
        onClick={() => {
          setOpen((current) => !current);
          setQuery("");
        }}
      >
        {selected ? `${selected.name} (${selected.code})` : allowEmpty ? emptyLabel : "Select a country"}
      </button>
      {open && (
        <div className="country-select-menu">
          <input
            autoFocus
            placeholder="Search countries"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="country-select-options">
            {allowEmpty && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
              >
                {emptyLabel}
              </button>
            )}
            {matches.map((country) => (
              <button
                type="button"
                key={country.code}
                className={country.code === value ? "active" : ""}
                onClick={() => {
                  onChange(country.code);
                  setOpen(false);
                }}
              >
                {country.name} ({country.code}) · {country.currency}
              </button>
            ))}
            {matches.length === 0 && <p className="muted">No countries match that search.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
