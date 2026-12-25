import { useEffect, useState } from "react";
import { api, apiUrl } from "../lib/api";

export type OAuthProviderId = "google" | "x" | "facebook" | "reddit" | "github";

type ProviderInfo = {
  id: OAuthProviderId;
  name: string;
  enabled: boolean;
  startPath: string;
};

const PROVIDER_MARKS: Record<OAuthProviderId, string> = {
  google: "G",
  x: "X",
  facebook: "f",
  reddit: "R",
  github: "GH",
};

function isOAuthProviderId(value: string): value is OAuthProviderId {
  return value === "google" || value === "x" || value === "facebook" || value === "reddit" || value === "github";
}

const FEATURED_PROVIDERS: ProviderInfo[] = [
  { id: "facebook", name: "Facebook", enabled: false, startPath: "/api/auth/oauth/facebook/start" },
  { id: "x", name: "X", enabled: false, startPath: "/api/auth/oauth/x/start" },
];

function listedProviders(list: unknown): ProviderInfo[] {
  if (!Array.isArray(list)) return FEATURED_PROVIDERS;
  const parsed = list.filter((item): item is ProviderInfo => {
    if (!item || typeof item !== "object") return false;
    const provider = item as Partial<ProviderInfo>;
    return (
      typeof provider.id === "string" &&
      isOAuthProviderId(provider.id) &&
      typeof provider.name === "string" &&
      typeof provider.startPath === "string"
    );
  });
  const byId = new Map(parsed.map((item) => [item.id, item]));
  const featured = FEATURED_PROVIDERS.map((item) => byId.get(item.id) || item);
  const rest = parsed.filter((item) => item.enabled && item.id !== "facebook" && item.id !== "x");
  return [...featured, ...rest];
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
  const [providers, setProviders] = useState<ProviderInfo[]>(FEATURED_PROVIDERS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api<{ providers: ProviderInfo[] }>("/api/auth/providers")
      .then((data) => {
        if (!cancelled) setProviders(listedProviders(data.providers));
      })
      .catch(() => {
        if (!cancelled) setProviders(FEATURED_PROVIDERS);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function start(provider: ProviderInfo) {
    onError("");
    if (mode === "signup" && !agreedToTerms) {
      onError("Please agree to the Terms of Service and Privacy Policy");
      return;
    }
    if (!provider.enabled) {
      onError(`${provider.name} sign-in is not available yet. Please use email and password.`);
      return;
    }
    const params = new URLSearchParams({
      mode,
      agreedToTerms: agreedToTerms || mode === "signin" ? "true" : "false",
      origin: window.location.origin,
    });
    if (redirectTo) params.set("redirect", redirectTo);
    window.location.assign(apiUrl(`${provider.startPath}?${params.toString()}`));
  }

  if (!loaded) return null;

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
            aria-label={`Continue with ${provider.name}`}
          >
            <span className="oauth-mark" aria-hidden="true">{PROVIDER_MARKS[provider.id]}</span>
            Continue with {provider.name}
            {!provider.enabled ? <span className="oauth-unavailable">Unavailable</span> : null}
          </button>
        ))}
      </div>
      {mode === "signin" ? (
        <p className="muted oauth-consent">
          By continuing, you confirm you are 18 or older and agree to the Terms of Service and Privacy Policy.
        </p>
      ) : null}
    </div>
  );
}
