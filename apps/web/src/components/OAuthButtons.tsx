import { useEffect, useState } from "react";
import { api, apiUrl } from "../lib/api";

export type OAuthProviderId = "google" | "x" | "facebook" | "reddit" | "github" | "discord";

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
  discord: "D",
};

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
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [loaded, setLoaded] = useState(false);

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
    window.location.assign(apiUrl(`${provider.startPath}?${params.toString()}`));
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
            aria-label={`Continue with ${provider.name}`}
          >
            <span className="oauth-mark" aria-hidden="true">{PROVIDER_MARKS[provider.id]}</span>
            Continue with {provider.name}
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
