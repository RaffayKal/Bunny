import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SessionUser } from "@bunny/shared";
import { api, apiUrl } from "../lib/api";
import { useAuth } from "../lib/auth";
import { consumeReturnTo } from "../lib/drafts";

export type OAuthProviderId = "google" | "x" | "facebook" | "reddit" | "github" | "discord";

type ProviderInfo = {
  id: OAuthProviderId;
  name: string;
  enabled: boolean;
  startPath: string;
};

type PollResult = {
  status: "pending" | "ready" | "error";
  code?: string;
  redirect?: string;
  mode?: string;
  error?: string;
};

const PROVIDER_MARKS: Record<OAuthProviderId, string> = {
  google: "G",
  x: "X",
  facebook: "f",
  reddit: "R",
  github: "GH",
  discord: "D",
};

const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 3 * 60 * 1000;

function isOAuthProviderId(value: string): value is OAuthProviderId {
  return value === "google" || value === "x" || value === "facebook" || value === "reddit" || value === "github" || value === "discord";
}

function enabledProviders(list: unknown): ProviderInfo[] {
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is ProviderInfo => {
    if (!item || typeof item !== "object") return false;
    const provider = item as Partial<ProviderInfo>;
    return (
      typeof provider.id === "string" &&
      isOAuthProviderId(provider.id) &&
      typeof provider.name === "string" &&
      typeof provider.startPath === "string" &&
      provider.enabled === true
    );
  });
}

function createPollId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function OAuthButtons({
  mode,
  agreedToTerms,
  redirectTo,
  onError,
}: {
  mode: "signin" | "signup";
  agreedToTerms: boolean;
  redirectTo?: string;
  onError: (message: string) => void;
}) {
  const { applySession } = useAuth();
  const navigate = useNavigate();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [activeProvider, setActiveProvider] = useState<OAuthProviderId | null>(null);
  const exchangingRef = useRef(false);
  const pollTimerRef = useRef<number | null>(null);
  const pollStopRef = useRef<(() => void) | null>(null);
  const popupRef = useRef<Window | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api<{ providers: ProviderInfo[] }>("/api/auth/providers")
      .then((data) => {
        if (!cancelled) setProviders(enabledProviders(data.providers));
      })
      .catch(() => {
        if (!cancelled) setProviders([]);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      pollStopRef.current?.();
    };
  }, []);

  function closePopup() {
    try {
      popupRef.current?.close();
    } catch {
      // Ignore popup close failures from the browser.
    }
    popupRef.current = null;
  }

  function stopPolling() {
    pollStopRef.current?.();
    pollStopRef.current = null;
    if (pollTimerRef.current != null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    exchangingRef.current = false;
    closePopup();
    setWaiting(false);
    setActiveProvider(null);
  }

  function startPolling(pollId: string) {
    pollStopRef.current?.();
    exchangingRef.current = false;
    const startedAt = Date.now();
    let stopped = false;

    const cleanup = () => {
      stopped = true;
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onVisible);
      if (pollTimerRef.current != null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const finishWaiting = () => {
      cleanup();
      pollStopRef.current = null;
      closePopup();
      setWaiting(false);
      setActiveProvider(null);
    };

    const pollOnce = async () => {
      if (stopped || exchangingRef.current) return;
      if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
        finishWaiting();
        onError("Social sign-in timed out. Please try again.");
        return;
      }
      try {
        const result = await api<PollResult>(`/api/auth/oauth/poll?id=${pollId}&_=${Date.now()}`);
        if (stopped) return;
        if (result.status === "pending") return;
        if (result.status === "error") {
          finishWaiting();
          onError(result.error || "Social sign-in could not be completed. Please try again.");
          return;
        }
        if (result.status === "ready" && result.code) {
          if (exchangingRef.current) return;
          exchangingRef.current = true;
          cleanup();
          pollStopRef.current = null;
          try {
            const data = await api<{ token: string; user: SessionUser }>("/api/auth/oauth/exchange", {
              method: "POST",
              body: JSON.stringify({ code: result.code }),
            });
            applySession(data.token, data.user);
            closePopup();
            const redirect = result.redirect || consumeReturnTo() || "/";
            const nextMode = result.mode || mode;
            if (nextMode === "signup") {
              navigate(redirect.startsWith("/") ? redirect : "/membership", { replace: true });
            } else {
              navigate(redirect.startsWith("/") ? redirect : "/", { replace: true });
            }
          } catch (err) {
            exchangingRef.current = false;
            closePopup();
            setWaiting(false);
            setActiveProvider(null);
            onError(err instanceof Error ? err.message : "Social sign-in could not be completed. Please try again.");
          }
        }
      } catch {
        // Keep polling through transient network errors until timeout.
      }
    };

    const schedule = () => {
      if (stopped) return;
      pollTimerRef.current = window.setTimeout(() => {
        void pollOnce().finally(schedule);
      }, POLL_INTERVAL_MS);
    };

    const onResume = () => {
      void pollOnce();
    };
    const onVisible = () => {
      if (!document.hidden) void pollOnce();
    };

    pollStopRef.current = cleanup;
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onVisible);
    void pollOnce();
    schedule();
  }

  function start(provider: ProviderInfo) {
    onError("");
    if (mode === "signup" && !agreedToTerms) {
      onError("Please agree to the Terms of Service and Privacy Policy");
      return;
    }
    if (!provider.enabled) return;
    const params = new URLSearchParams({
      mode,
      agreedToTerms: agreedToTerms || mode === "signin" ? "true" : "false",
      origin: window.location.origin,
    });
    if (redirectTo) params.set("redirect", redirectTo);

    const pollId = createPollId();
    params.set("pollId", pollId);
    const popup = window.open(apiUrl(`${provider.startPath}?${params.toString()}`), "bunny-oauth", "popup,width=500,height=680");
    if (!popup) {
      params.delete("pollId");
      window.location.assign(apiUrl(`${provider.startPath}?${params.toString()}`));
      return;
    }

    stopPolling();
    popupRef.current = popup;
    setWaiting(true);
    setActiveProvider(provider.id);
    startPolling(pollId);
  }

  if (!loaded || providers.length === 0) return null;

  const layoutClass =
    providers.length === 1
      ? "oauth-buttons oauth-buttons-one"
      : providers.length === 2
        ? "oauth-buttons oauth-buttons-two"
        : "oauth-buttons";

  return (
    <div className="oauth-block">
      <p className="oauth-divider"><span>or continue with</span></p>
      <div className={layoutClass}>
        {providers.map((provider) => (
          <button
            key={provider.id}
            className={`btn secondary oauth-btn oauth-${provider.id}`}
            type="button"
            onClick={() => start(provider)}
            disabled={waiting}
            aria-label={`Continue with ${provider.name}`}
          >
            <span className="oauth-mark" aria-hidden="true">{PROVIDER_MARKS[provider.id]}</span>
            {waiting && activeProvider === provider.id ? "Finishing sign-in…" : `Continue with ${provider.name}`}
          </button>
        ))}
      </div>
      {waiting ? (
        <p className="muted oauth-wait">
          Complete sign-in in the popup.{" "}
          <button className="oauth-cancel" type="button" onClick={() => { stopPolling(); onError(""); }}>
            Cancel
          </button>
        </p>
      ) : null}
      {mode === "signin" ? (
        <p className="muted oauth-consent">
          By continuing, you confirm you are 18 or older and agree to the Terms of Service and Privacy Policy.
        </p>
      ) : null}
    </div>
  );
}
