const RETURN_TO_KEY = "bunny_return_to";

export function saveDraft<T>(key: string, value: T) {
  sessionStorage.setItem(key, JSON.stringify(value));
}

export function loadDraft<T>(key: string): T | null {
  const raw = sessionStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearDraft(key: string) {
  sessionStorage.removeItem(key);
}

export function rememberReturnTo(path: string) {
  sessionStorage.setItem(RETURN_TO_KEY, path);
}

export function readReturnTo(search = window.location.search) {
  const params = new URLSearchParams(search);
  return params.get("returnTo") || sessionStorage.getItem(RETURN_TO_KEY) || "";
}

export function consumeReturnTo(search = window.location.search) {
  const value = readReturnTo(search);
  sessionStorage.removeItem(RETURN_TO_KEY);
  return value;
}

export function withReturnTo(path: string, returnTo: string) {
  rememberReturnTo(returnTo);
  const hashIndex = path.indexOf("#");
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : "";
  const base = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const join = base.includes("?") ? "&" : "?";
  return `${base}${join}returnTo=${encodeURIComponent(returnTo)}${hash}`;
}

export function verificationHref(returnTo = "/dating") {
  return withReturnTo("/profile#verification", returnTo);
}
