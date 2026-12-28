export const THEME_KEY = "bunny_theme";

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
}

export function toggleTheme(current: BunnyTheme): BunnyTheme {
  const next = current === "dark" ? "light" : "dark";
  applyTheme(next);
  return next;
}
