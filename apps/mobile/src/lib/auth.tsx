import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SessionUser } from "@bunny/shared";
import { api, getToken, setToken } from "./api";

type AuthState = {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: { email: string; password: string; name: string; country?: string; city?: string; postalCode?: string; agreedToTerms?: boolean }) => Promise<void>;
  applySession: (token: string, user: SessionUser) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (user: SessionUser | null) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const token = await getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api<{ user: SessionUser }>("/api/auth/me");
      setUser(data.user);
    } catch {
      await setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      setUser,
      refresh,
      logout: async () => {
        await setToken(null);
        setUser(null);
      },
      applySession: async (token, nextUser) => {
        await setToken(token);
        setUser(nextUser);
      },
      login: async (email, password) => {
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/signin", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        await setToken(data.token);
        setUser(data.user);
      },
      signup: async (payload) => {
        const data = await api<{ token: string; user: SessionUser }>("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await setToken(data.token);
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
