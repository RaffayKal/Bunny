import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const data = await api<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setMessage(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start password reset");
    }
  }

  return (
    <form className="card" onSubmit={onSubmit} style={{ maxWidth: 460 }}>
      <h1>Forgot password</h1>
      <p className="muted">Enter your email and we will send a reset link if the account exists.</p>
      {error && <div className="error">{error}</div>}
      {message && <div className="notice">{message}</div>}
      <label className="field">Email<input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
      <button className="btn" type="submit">Send reset link</button>
      <p className="muted"><Link to="/login">Back to sign in</Link></p>
    </form>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: params.get("token") || "", password }),
      });
      setMessage("Password updated. You can sign in with the new password.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password");
    }
  }

  return (
    <form className="card" onSubmit={onSubmit} style={{ maxWidth: 460 }}>
      <h1>Reset password</h1>
      {error && <div className="error">{error}</div>}
      {message && <div className="notice">{message}</div>}
      <label className="field">New password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></label>
      <button className="btn" type="submit">Update password</button>
      <p className="muted"><Link to="/login">Sign in</Link></p>
    </form>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { refresh } = useAuth();
  const [message, setMessage] = useState("Verifying your email…");
  const [error, setError] = useState("");

  useEffect(() => {
    const token = params.get("token") || "";
    if (!token) {
      setError("Missing verification token");
      setMessage("");
      return;
    }
    void api(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async () => {
        setMessage("Email verified. You can continue using Bunny.");
        await refresh();
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not verify email");
        setMessage("");
      });
  }, [params, refresh]);

  return (
    <div className="card" style={{ maxWidth: 460 }}>
      <h1>Verify email</h1>
      {error && <div className="error">{error}</div>}
      {message && <div className="notice">{message}</div>}
      <p className="muted"><Link to="/profile">Go to profile</Link></p>
    </div>
  );
}
