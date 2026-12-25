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

const FALLBACK_PROVIDERS: ProviderInfo[] = [
  { id: "google", name: "Google", enabled: false, startPath: "/api/auth/oauth/google/start" },
  { id: "x", name: "X", enabled: false, startPath: "/api/auth/oauth/x/start" },
  { id: "facebook", name: "Facebook", enabled: false, startPath: "/api/auth/oauth/facebook/start" },
  { id: "reddit", name: "Reddit", enabled: false, startPath: "/api/auth/oauth/reddit/start" },
  { id: "github", name: "GitHub", enabled: false, startPath: "/api/auth/oauth/github/start" },
];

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
  const [providers, setProviders] = useState<ProviderInfo[]>(FALLBACK_PROVIDERS);

  useEffect(() => {
    void api<{ providers: ProviderInfo[] }>("/api/auth/providers")
      .then((data) => {
        if (Array.isArray(data.providers) && data.providers.length) setProviders(data.providers);
      })
      .catch(() => setProviders(FALLBACK_PROVIDERS));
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

  return (
    <div className="oauth-block">
      <p className="oauth-divider"><span>or continue with</span></p>
      <div className="oauth-buttons">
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
