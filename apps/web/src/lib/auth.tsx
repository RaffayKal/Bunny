import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SessionUser } from "@bunny/shared";
import { api, setToken, getToken } from "./api";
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api<{ user: SessionUser }>("/api/auth/me");
      setUser(data.user);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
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
        setToken(null);
        setUser(null);
      },
      applySession: (token, nextUser) => {
        setToken(token);
        setUser(nextUser);
      },
      login: async (email, password) => {
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/signin", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        setToken(data.token);
        setUser(data.user);
      },
      signup: async (payload) => {
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setToken(data.token);
        setUser(data.user);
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
