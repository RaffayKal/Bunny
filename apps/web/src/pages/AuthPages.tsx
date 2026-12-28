import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { consumeReturnTo, readReturnTo } from "../lib/drafts";
import { CountrySelect } from "../components/CountrySelect";
import { OAuthButtons } from "../components/OAuthButtons";
import { RoyalSanctuary } from "../components/RoyalChrome";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [appealReason, setAppealReason] = useState("");
  const [appealNotice, setAppealNotice] = useState("");
  const returnTo = params.get("returnTo") || readReturnTo();
  const showDemoAccounts = import.meta.env.DEV;
  const oauthError = params.get("oauthError") || params.get("error") || "";
  const accountDeleted = params.get("deleted") === "1";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await login(email, password);
      navigate(consumeReturnTo() || "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    }
  }

  return (
    <RoyalSanctuary>
    <form className="card" onSubmit={onSubmit}>
      <h1>Sign in</h1>
      {accountDeleted ? <div className="notice">Your Bunny account was deleted.</div> : null}
      {showDemoAccounts ? <p className="muted">Demo accounts use password123. Try maya@bunny.app, emma@bunny.app, naledi@bunny.app, or admin@bunny.app.</p> : null}
      {(error || oauthError) && <div className="error">{error || oauthError}</div>}
      <OAuthButtons mode="signin" agreedToTerms redirectTo={returnTo || "/"} onError={setError} />
      <label className="field">Email<input value={email} onChange={(e) => setEmail(e.target.value)} placeholder={showDemoAccounts ? "maya@bunny.app" : "you@example.com"} autoComplete="username" /></label>
      <label className="field">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={showDemoAccounts ? "password123" : undefined} autoComplete="current-password" /></label>
      <button className="btn" type="submit">Sign in</button>
      <p className="muted"><Link to="/forgot-password">Forgot password?</Link></p>
      {(error.toLowerCase().includes("suspended") || error.toLowerCase().includes("banned")) ? (
        <div className="card">
          <h2>Appeal this restriction</h2>
          <p className="muted">You cannot sign in while the account is restricted. Submit an appeal and the owner will review it.</p>
          <textarea value={appealReason} onChange={(e) => setAppealReason(e.target.value)} rows={3} placeholder="Explain why this restriction should be reviewed" />
          {appealNotice ? <div className="notice">{appealNotice}</div> : null}
          <button
            className="btn secondary"
            type="button"
            onClick={async () => {
              try {
                await api("/api/appeals", { method: "POST", body: JSON.stringify({ email, password, reason: appealReason }) });
                setAppealNotice("Appeal submitted. The owner will review it.");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not submit the appeal");
              }
            }}
          >
            Submit appeal
          </button>
        </div>
      ) : null}
      <p className="muted">New here? <Link to={returnTo ? `/signup?returnTo=${encodeURIComponent(returnTo)}` : "/signup"}>Create an account</Link></p>
    </form>
    </RoyalSanctuary>
  );
}

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo") || readReturnTo();
  const [form, setForm] = useState({ name: "", email: "", password: "", country: "US", city: "Austin", postalCode: "" });
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!agreedToTerms) {
      setError("Please agree to the Terms of Service and Privacy Policy");
      return;
    }
    try {
      await signup({ ...form, agreedToTerms: true });
      navigate(returnTo ? `/membership?returnTo=${encodeURIComponent(returnTo)}` : "/membership");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    }
  }

  return (
    <RoyalSanctuary>
    <form className="card" onSubmit={onSubmit}>
      <h1>Join Bunny</h1>
      {error && <div className="error">{error}</div>}
      <OAuthButtons
        mode="signup"
        agreedToTerms={agreedToTerms}
        redirectTo={returnTo ? `/membership?returnTo=${encodeURIComponent(returnTo)}` : "/membership"}
        onError={setError}
      />
      <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label className="field">Email<input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
      <label className="field">Password<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
      <div className="field">
        <span id="signup-country-label">Country</span>
        <CountrySelect labelledBy="signup-country-label" value={form.country} onChange={(country) => setForm({ ...form, country })} />
      </div>
      <label className="field">City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
      <label className="field">Postal code<input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></label>
      <label className="row">
        <input type="checkbox" checked={agreedToTerms} onChange={(e) => setAgreedToTerms(e.target.checked)} required />
        <span className="consent-copy">
          I agree to the <Link to="/terms">Terms of Service</Link>, <Link to="/guidelines">Community Guidelines</Link>, and <Link to="/privacy">Privacy Policy</Link>
        </span>
      </label>
      <button className="btn" type="submit">Create account</button>
    </form>
    </RoyalSanctuary>
  );
}
