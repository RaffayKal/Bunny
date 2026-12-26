import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { countryByCode, searchCountries } from "@bunny/shared";

function countryFlag(code: string) {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return "🏳️";
  return String.fromCodePoint(...[...normalized].map((char) => 127397 + char.charCodeAt(0)));
}

type MenuBox = { top: number; left: number; width: number; maxHeight: number; placement: "bottom" | "top" };

export function CountrySelect({
  value,
  onChange,
  allowEmpty = false,
  emptyLabel = "All countries",
  label = "Country",
  labelledBy,
  hideFlags = false,
}: {
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  label?: string;
  labelledBy?: string;
  hideFlags?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuBox, setMenuBox] = useState<MenuBox | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selected = value ? countryByCode(value) : undefined;
  const matches = useMemo(() => searchCountries(query), [query]);
  const options = useMemo(
    () => (allowEmpty ? [{ code: "", name: emptyLabel, currency: "" }, ...matches] : matches),
    [allowEmpty, emptyLabel, matches],
  );
  const selectedLabel = selected ? selected.name : allowEmpty ? emptyLabel : "Select a country";
  const selectedMeta = selected ? selected.code : "";

  function placeMenu() {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const gutter = 12;
    const width = Math.min(Math.max(rect.width, 280), window.innerWidth - gutter * 2);
    const left = Math.min(Math.max(gutter, rect.left), window.innerWidth - width - gutter);
    const spaceBelow = window.innerHeight - rect.bottom - gutter;
    const spaceAbove = rect.top - gutter;
    const placement = spaceBelow < 240 && spaceAbove > spaceBelow ? "top" : "bottom";
    const maxHeight = Math.max(180, Math.min(320, placement === "bottom" ? spaceBelow : spaceAbove));
    const top = placement === "bottom" ? rect.bottom + 8 : Math.max(gutter, rect.top - maxHeight - 8);
    setMenuBox({ top, left, width, maxHeight, placement });
  }

  useLayoutEffect(() => {
    if (!open) return;
    placeMenu();
    const onReposition = () => placeMenu();
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(Math.max(0, options.findIndex((item) => item.code === value)));
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  function choose(code: string) {
    onChange(code);
    setOpen(false);
    buttonRef.current?.focus();
  }

  function onButtonKey(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setOpen(true);
    }
  }

  function onSearchKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(options.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const next = options[activeIndex];
      if (next) choose(next.code);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  }

  const menu = open && menuBox
    ? createPortal(
        <div
          ref={menuRef}
          className={`country-select-menu ${menuBox.placement}`}
          style={{ top: menuBox.top, left: menuBox.left, width: menuBox.width, maxHeight: menuBox.maxHeight }}
        >
          <input
            ref={searchRef}
            aria-label="Search countries"
            placeholder="Search countries"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onSearchKey}
          />
          <div className="country-select-options" id={listId} role="listbox" aria-label={label}>
            {options.map((country, index) => (
              <button
                type="button"
                role="option"
                aria-selected={country.code === value}
                key={country.code || "all"}
                className={`${country.code === value ? "active" : ""}${index === activeIndex ? " focused" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(country.code)}
              >
                {hideFlags ? null : <span className="country-select-flag" aria-hidden="true">{country.code ? countryFlag(country.code) : "🌐"}</span>}
                <span className="country-select-name">{country.name}</span>
                {country.code ? <span className="country-select-code">{country.code}</span> : null}
              </button>
            ))}
            {matches.length === 0 && <p className="muted">No countries match that search.</p>}
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className={`country-select${open ? " open" : ""}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="country-select-button"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onButtonKey}
      >
        {hideFlags ? null : <span className="country-select-flag" aria-hidden="true">{selected ? countryFlag(selected.code) : "🌐"}</span>}
        <span className="country-select-value">
          <span className="country-select-label">{selectedLabel}</span>
          {selectedMeta ? <span className="country-select-code">{selectedMeta}</span> : null}
        </span>
        <span className="country-select-chevron" aria-hidden="true" />
      </button>
      {menu}
    </div>
  );
}
