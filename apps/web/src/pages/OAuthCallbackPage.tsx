import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { consumeReturnTo } from "../lib/drafts";

export function OAuthCallbackPage() {
  const { applySession } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState(params.get("error") || "");

  useEffect(() => {
    const incomingError = params.get("error");
    if (incomingError) {
      setError(incomingError);
      return;
    }
    const code = params.get("code") || "";
    if (!code) {
      setError("Social sign-in could not be completed. Please try again.");
      return;
    }
    const redirect = params.get("redirect") || consumeReturnTo() || "/";
    const mode = params.get("mode");
    void api<{ token: string; user: SessionUser }>("/api/auth/oauth/exchange", {
      method: "POST",
      body: JSON.stringify({ code }),
    })
      .then((data) => {
        applySession(data.token, data.user);
        if (mode === "signup") {
          navigate(redirect.startsWith("/") ? redirect : "/membership", { replace: true });
          return;
        }
        navigate(redirect.startsWith("/") ? redirect : "/", { replace: true });
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Social sign-in could not be completed. Please try again.");
      });
  }, [applySession, navigate, params]);

  return (
    <div className="card" style={{ maxWidth: 460 }}>
      <h1>{error ? "Could not sign in" : "Signing you in"}</h1>
      {error ? (
        <>
          <div className="error">{error}</div>
          <p className="muted"><Link to="/login">Back to sign in</Link></p>
        </>
      ) : (
        <p className="muted">Finishing social sign-in…</p>
      )}
    </div>
  );
}
