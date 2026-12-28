import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SessionUser } from "@bunny/shared";
import { api, ApiError, setToken, getToken } from "./api";
import { BUNNY_DATA_EVENT } from "./liveSync";

type AuthState = {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: { email: string; password: string; name: string; country?: string; city?: string; postalCode?: string; agreedToTerms?: boolean }) => Promise<void>;
  applySession: (token: string, user: SessionUser) => void;
  logout: () => void;
  refresh: () => Promise<void>;
  setUser: (user: SessionUser | null) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export const SESSION_RESTORE_TIMEOUT_MS = 8000;
const SESSION_RESTORE_ATTEMPTS = 2;

export function isRevokedSessionError(error: unknown) {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 401) return true;
  if (error.status !== 403) return false;
  return error.code === "ACCOUNT_BANNED" || error.code === "ACCOUNT_SUSPENDED" || /banned|suspended|revoked|deleted/i.test(error.message);
}

function wait(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function fetchSessionUser() {
  const controller = new AbortController();
  let timer = 0;
  const request = api<{ user: SessionUser }>("/api/auth/me", { signal: controller.signal });
  void request.catch(() => undefined);
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          controller.abort();
          reject(new ApiError(504, "Session restore timed out"));
        }, SESSION_RESTORE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const restoreSeq = useRef(0);
  const restoreInFlight = useRef(false);
  const userRef = useRef<SessionUser | null>(null);
  userRef.current = user;

  async function refresh() {
    if (restoreInFlight.current) return;
    const seq = ++restoreSeq.current;
    const token = getToken();
    if (!token) {
      if (seq !== restoreSeq.current) return;
      setUser(null);
      setLoading(false);
      return;
    }
    restoreInFlight.current = true;
    if (!userRef.current) setLoading(true);
    try {
      for (let attempt = 0; attempt < SESSION_RESTORE_ATTEMPTS; attempt += 1) {
        try {
          const data = await fetchSessionUser();
          if (seq !== restoreSeq.current || getToken() !== token) return;
          if (!data.user) throw new ApiError(503, "Session restore returned no user");
          setUser(data.user);
          return;
        } catch (error) {
          if (seq !== restoreSeq.current) return;
          if (isRevokedSessionError(error)) {
            setToken(null);
            setUser(null);
            return;
          }
          if (attempt + 1 < SESSION_RESTORE_ATTEMPTS) await wait(400);
        }
      }
    } finally {
      if (seq === restoreSeq.current) {
        restoreInFlight.current = false;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    void refresh();
    const onLive = () => {
      if (document.visibilityState === "hidden") return;
      void refresh();
    };
    window.addEventListener("focus", onLive);
    document.addEventListener("visibilitychange", onLive);
    window.addEventListener(BUNNY_DATA_EVENT, onLive);
    return () => {
      restoreSeq.current += 1;
      restoreInFlight.current = false;
      window.removeEventListener("focus", onLive);
      document.removeEventListener("visibilitychange", onLive);
      window.removeEventListener(BUNNY_DATA_EVENT, onLive);
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      setUser,
      refresh,
      logout: () => {
        restoreSeq.current += 1;
        restoreInFlight.current = false;
        setToken(null);
        setUser(null);
        setLoading(false);
      },
      applySession: (token, nextUser) => {
        restoreSeq.current += 1;
        restoreInFlight.current = false;
        setToken(token);
        setUser(nextUser);
        setLoading(false);
      },
      login: async (email, password) => {
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/signin", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        restoreSeq.current += 1;
        restoreInFlight.current = false;
        setToken(data.token);
        setUser(data.user);
        setLoading(false);
      },
      signup: async (payload) => {
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        restoreSeq.current += 1;
        restoreInFlight.current = false;
        setToken(data.token);
        setUser(data.user);
        setLoading(false);
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
