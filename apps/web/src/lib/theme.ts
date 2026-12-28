export const THEME_KEY = "bunny_theme";
export const THEME_EVENT = "bunny-theme";

export type BunnyTheme = "light" | "dark";

export function readStoredTheme(): BunnyTheme {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(theme: BunnyTheme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("admin-dark", theme === "dark");
  root.style.colorScheme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore quota / private mode */
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
}

export function subscribeTheme(onChange: (theme: BunnyTheme) => void) {
  const sync = () => onChange(readStoredTheme());
  window.addEventListener(THEME_EVENT, sync);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener(THEME_EVENT, sync);
    window.removeEventListener("storage", sync);
  };
}

export function toggleTheme(current: BunnyTheme): BunnyTheme {
  const next = current === "dark" ? "light" : "dark";
  applyTheme(next);
  return next;
}
