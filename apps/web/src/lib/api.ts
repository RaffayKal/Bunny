import { notifyLiveData } from "./liveSync";

const WORKER_API_URL = "https://api.playbunny.app";

function resolveApiBase() {
  const configured = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "playbunny.app" || host === "www.playbunny.app" || host === "bunny-web-dgc.pages.dev" || host.endsWith(".pages.dev")) {
      return WORKER_API_URL;
    }
  }
  return "";
}

export function apiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${resolveApiBase()}${path}`;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getToken() {
  return localStorage.getItem("bunny_token");
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem("bunny_token", token);
  else localStorage.removeItem("bunny_token");
}

const getCache = new Map<string, unknown>();

export function clearGetCache() {
  getCache.clear();
}

function cacheKey(path: string, options: RequestInit) {
  const method = (options.method || "GET").toUpperCase();
  if (method !== "GET") return "";
  return `${getToken() || ""}|${apiUrl(path)}`;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const method = (options.method || "GET").toUpperCase();
  const key = cacheKey(path, options);
  if (method !== "GET") getCache.clear();
  const res = await fetch(apiUrl(path), { cache: "no-store", ...options, headers });
  if (res.status === 304 && key && getCache.has(key)) {
    return getCache.get(key) as T;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (key && getCache.has(key) && (res.status === 304 || res.status >= 500)) {
      return getCache.get(key) as T;
    }
    throw new ApiError(res.status, data.error || "Request failed", data.code);
  }
  if (key) getCache.set(key, data);
  if (method !== "GET") notifyLiveData();
  return data as T;
}
