import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { formatMoney, type MembershipInfo, type SavedPaymentMethod, type SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { consumeReturnTo, readReturnTo } from "../lib/drafts";
import { useMembershipPrice } from "../lib/membershipPrice";
import { CardCorner, CrownArch, DividerGem, HeartCrest } from "../components/Ornaments";

export function MembershipPage() {
  const { user, loading: authLoading, setUser } = useAuth();
  const livePrice = useMembershipPrice();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo") || readReturnTo();
  const [info, setInfo] = useState<MembershipInfo | null>(null);
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [methodType, setMethodType] = useState<"card" | "bank_account" | "cashapp">("card");
  const [selectedMethodId, setSelectedMethodId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canceling, setCanceling] = useState(false);

  async function load() {
    if (!user) return;
    const data = await api<{ membership: MembershipInfo }>("/api/membership");
    setInfo(data.membership);
    try {
      const methodData = await api<{ methods: SavedPaymentMethod[] }>("/api/payments/methods");
      setMethods(methodData.methods);
    } catch {
      setMethods([]);
    }
  }

  useEffect(() => {
    void load().catch((err) => setError(err.message));
  }, [user?.id]);

  useEffect(() => {
    const sessionId = params.get("session_id");
    if (!user || params.get("stripe") !== "success" || !sessionId) return;
    void api<{ user: SessionUser; membership: MembershipInfo }>(`/api/membership/stripe/verify?session_id=${encodeURIComponent(sessionId)}`)
      .then((data) => {
        setUser(data.user);
        setInfo(data.membership);
        const next = consumeReturnTo();
        if (next) navigate(next);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not verify Stripe payment"));
  }, [user?.id, params]);

  async function startCheckout() {
    if (!info) return;
    setError("");
    setBusy(true);
    try {
      if (info.stripeEnabled) {
        const data = await api<{ url: string }>("/api/membership/stripe/checkout", {
          method: "POST",
          body: JSON.stringify(returnTo ? { returnTo } : {}),
        });
        if (data.url) window.location.href = data.url;
        return;
      }
      setCheckoutOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout");
    } finally {
      setBusy(false);
    }
  }

  async function completeDemoPay() {
    setError("");
    setBusy(true);
    try {
      const data = await api<{ user: SessionUser; membership: MembershipInfo }>("/api/membership/pay", {
        method: "POST",
        body: JSON.stringify(
          selectedMethodId
            ? { paymentMethodId: selectedMethodId }
            : { type: methodType, bankName: methodType === "bank_account" ? "Demo Bank" : undefined, last4: methodType === "bank_account" ? "4242" : undefined },
        ),
      });
      setUser(data.user);
      setInfo(data.membership);
      setCheckoutOpen(false);
      const next = consumeReturnTo();
      if (next) navigate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete payment");
    } finally {
      setBusy(false);
    }
  }

  const priceLabel = livePrice.priceLabel || info?.priceLabel || "$0.99/month";
  const priceUsd = livePrice.priceUsd || priceLabel.replace("/month", " USD/month");
  const priceUsdWithTax = livePrice.priceUsdWithTax || `${priceUsd} + applicable taxes`;

  if (authLoading) {
    return (
      <div className="card">
        <h1>Membership</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="royal-paywall">
        <CrownArch className="royal-paywall-crown" />
        <div className="royal-paywall-frame">
          <CardCorner className="royal-paywall-corner tl" />
          <CardCorner className="royal-paywall-corner tr" />
          <CardCorner className="royal-paywall-corner bl" />
          <CardCorner className="royal-paywall-corner br" />
          <HeartCrest className="royal-paywall-heart" />
          <h1>Membership</h1>
          <p className="royal-paywall-price">{priceUsdWithTax}</p>
          <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
          <p>Sign in to pay {priceUsdWithTax} in-app with Stripe. Membership activates immediately after payment.</p>
          <Link className="btn" to="/login">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="royal-paywall">
        <CrownArch className="royal-paywall-crown" />
        <div className="royal-paywall-frame">
          <CardCorner className="royal-paywall-corner tl" />
          <CardCorner className="royal-paywall-corner tr" />
          <CardCorner className="royal-paywall-corner bl" />
          <CardCorner className="royal-paywall-corner br" />
          <HeartCrest className="royal-paywall-heart" />
          <div className="spread">
            <h1>Membership</h1>
            <span className={`badge ${info?.active ? "gold" : "warn"}`}>
              {info?.active ? "Active member" : "Not a member"}
            </span>
          </div>
          <p className="royal-paywall-price">{priceUsdWithTax}</p>
          <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
          <ul className="royal-paywall-benefits">
            <li>Post jobs and listings for free</li>
            <li>Unlock messaging, offers, and hiring</li>
            <li>Protected Payment on booked jobs</li>
          </ul>
          <p className="muted">Every hirer and helper pays {priceUsdWithTax} through Bunny. The {priceUsd} base price does not include taxes or government or regulatory fees. Cards, bank accounts, Apple Pay, Google Pay, and Cash App Pay are handled by Stripe.</p>
          {info?.expiresAt && <p className="muted">Current period ends {new Date(info.expiresAt).toLocaleDateString()}</p>}
          {returnTo ? <p><Link className="btn secondary" to={returnTo}>Return to where you left off</Link></p> : null}
          {error && <div className="error">{error}</div>}
          {info && !info.active ? (
            <button className={`btn ${busy ? "loading" : ""}`} disabled={busy} onClick={() => void startCheckout()}>
              Pay {priceUsdWithTax} in-app
            </button>
          ) : null}
        </div>
      </div>

      {info && !info.active && (
        <div className="card">
          <h2>Pay {priceUsdWithTax} in-app</h2>
          <p>This is the only membership payment path. After Stripe or local checkout succeeds, you become an active member right away.</p>
          <p className="muted">By paying, you agree to the <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>. Membership is {priceUsdWithTax} and renews automatically until you cancel. Stripe Tax is calculated exclusively at checkout and added on top of the {priceUsd} base price.</p>
          <button className={`btn ${busy ? "loading" : ""}`} disabled={busy} onClick={() => void startCheckout()}>
            Pay {priceUsdWithTax} in-app
          </button>
        </div>
      )}

      {checkoutOpen && info && !info.active && (
        <div className="card">
          <h2>In-app checkout</h2>
          <p className="muted">Choose a saved method or a quick payment option.</p>
          <p className="muted">Checkout is covered by the <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link>. Membership is {priceUsdWithTax}.</p>
          <div className="checkout-options">
          {methods.map((method) => (
            <label key={method.id}>
              <input
                type="radio"
                name="membership-method"
                checked={selectedMethodId === method.id}
                onChange={() => setSelectedMethodId(method.id)}
              />
              {method.brand || method.bankName} · {method.type} · •••• {method.last4}
            </label>
          ))}
          <label>
            <input type="radio" name="membership-method" checked={!selectedMethodId && methodType === "card"} onChange={() => { setSelectedMethodId(""); setMethodType("card"); }} />
            Quick card checkout
          </label>
          <label>
            <input type="radio" name="membership-method" checked={!selectedMethodId && methodType === "bank_account"} onChange={() => { setSelectedMethodId(""); setMethodType("bank_account"); }} />
            Quick bank checkout
          </label>
          <label>
            <input type="radio" name="membership-method" checked={!selectedMethodId && methodType === "cashapp"} onChange={() => { setSelectedMethodId(""); setMethodType("cashapp"); }} />
            Quick Cash App Pay checkout
          </label>
          </div>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => void completeDemoPay()}>Pay {priceUsdWithTax} and activate</button>
            <button className="btn secondary" onClick={() => setCheckoutOpen(false)}>Cancel</button>
          </div>
        </div>
      )}

      {info?.receipts?.length ? (
        <div className="card">
          <h2>Membership receipts</h2>
          {info.receipts.map((receipt) => (
            <p key={receipt.id}>
              {receipt.receiptNumber || receipt.referenceCode}: {formatMoney(receipt.amount, receipt.currency, "en-US")} · {receipt.methodLabel || receipt.source} · {receipt.status}
            </p>
          ))}
        </div>
      ) : null}

      {info?.active && (
        <div className="card">
          <h2>Manage membership</h2>
          <button
            className="btn danger"
            disabled={canceling}
            onClick={async () => {
              setError("");
              setCanceling(true);
              try {
                const data = await api<{ user: SessionUser }>("/api/membership/cancel", { method: "POST" });
                setUser(data.user);
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not cancel membership");
              } finally {
                setCanceling(false);
              }
            }}
          >
            {canceling ? "Canceling…" : "Cancel membership"}
          </button>
        </div>
      )}
    </div>
  );
}
