import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  bankRailForCountry,
  bankRailLabel,
  formatMoney,
  localeForCountry,
  type EarningsSummary,
  type JobPaymentDto,
  type SavedPaymentMethod,
  type SessionUser,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { consumeReturnTo, readReturnTo, rememberReturnTo } from "../lib/drafts";
import { CountrySelect } from "../components/CountrySelect";
import { DividerGem } from "../components/Ornaments";

function safeInternalPath(value: string) {
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 300) return "";
  return path;
}

function methodLabel(method: SavedPaymentMethod) {
  if (method.type === "bank_account" || method.type === "us_bank_account") {
    const kind = method.accountType ? `${method.accountType} ` : "";
    const rail = method.rail ? ` · ${bankRailLabel(method.rail)}` : "";
    const country = method.country ? ` · ${method.country}` : "";
    return `${method.bankName || method.brand} · ${kind}•••• ${method.last4}${rail}${country}`;
  }
  if (method.type === "cashapp") return `${method.brand} · Cash App Pay`;
  if (method.type === "link") {
    return method.last4 ? `${method.brand || "Stripe Link"} · •••• ${method.last4}` : method.brand || "Stripe Link";
  }
  if (!method.last4) return method.brand;
  return `${method.brand} · •••• ${method.last4}`;
}

function payoutMethodLabel(user: SessionUser, earnings: EarningsSummary | null) {
  const name = earnings?.payoutBankName || user.payoutBankName;
  if (!name) return "";
  const accountType = earnings?.payoutAccountType || user.payoutAccountType;
  const last4 = earnings?.payoutLast4 || user.payoutLast4;
  const rail = earnings?.payoutRail || user.payoutRail;
  const country = earnings?.payoutCountry || user.payoutCountry;
  const isCard = rail === "card" || accountType === "debit";
  const parts = [
    name,
    accountType && !isCard ? accountType : isCard ? "debit card" : "",
    last4 ? `•••• ${last4}` : "",
    !isCard && rail ? bankRailLabel(rail) : "",
    country || "",
  ].filter(Boolean);
  return `${isCard ? "Linked debit card" : "Linked bank"}: ${parts.join(" · ")}`;
}

export function WalletPage() {
  const { user, loading: authLoading, setUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeInternalPath(params.get("returnTo") || readReturnTo());
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [receipts, setReceipts] = useState<JobPaymentDto[]>([]);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [paymentsReady, setPaymentsReady] = useState(false);
  const [cashtag, setCashtag] = useState(user?.payoutCashtag || "");
  const [bankCountry, setBankCountry] = useState(user?.country || "US");
  const [accountHolderName, setAccountHolderName] = useState(user?.name || "");
  const [routingNumber, setRoutingNumber] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [accountType, setAccountType] = useState<"checking" | "savings">("checking");
  const [cardholderName, setCardholderName] = useState(user?.name || "");
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [payoutMethodType, setPayoutMethodType] = useState<"bank" | "card">("bank");
  const [payoutCountry, setPayoutCountry] = useState(user?.country || "US");
  const [payoutHolderName, setPayoutHolderName] = useState(user?.name || "");
  const [payoutRouting, setPayoutRouting] = useState("");
  const [payoutAccount, setPayoutAccount] = useState("");
  const [payoutConfirm, setPayoutConfirm] = useState("");
  const [payoutAccountType, setPayoutAccountType] = useState<"checking" | "savings">("checking");
  const [payoutCardName, setPayoutCardName] = useState(user?.name || "");
  const [payoutCardNumber, setPayoutCardNumber] = useState("");
  const [payoutExpiry, setPayoutExpiry] = useState("");
  const [payoutCvc, setPayoutCvc] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [bannerTarget, setBannerTarget] = useState<"wallet" | "payments" | "payouts">("wallet");
  const paymentBannerRef = useRef<HTMLDivElement>(null);
  const payoutBannerRef = useRef<HTMLDivElement>(null);
  const [connecting, setConnecting] = useState(false);
  const [savingSetup, setSavingSetup] = useState(false);
  const [linkingBank, setLinkingBank] = useState(false);
  const [savingPayout, setSavingPayout] = useState(false);
  const [removingPayout, setRemovingPayout] = useState(false);

  async function load() {
    const methodData = await api<{ methods: SavedPaymentMethod[]; demoEnabled: boolean; stripeEnabled: boolean }>("/api/payments/methods");
    setMethods(methodData.methods);
    setDemoEnabled(methodData.demoEnabled);
    setStripeEnabled(methodData.stripeEnabled);
    setPaymentsReady(true);
    const earn = await api<{ earnings: EarningsSummary }>("/api/payments/earnings");
    setEarnings(earn.earnings);
    const rec = await api<{ receipts: JobPaymentDto[] }>("/api/payments/receipts");
    setReceipts(rec.receipts);
  }

  useEffect(() => {
    if (user) void load().catch((err) => setError(err.message));
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    const connectState = params.get("connect");
    if (connectState !== "return" && connectState !== "refresh") return;
    void api<{ user: SessionUser }>("/api/payments/payouts/connect/refresh", { method: "POST" })
      .then((data) => {
        setUser(data.user);
        setNotice(connectState === "return" ? "Stripe Connect payout setup updated." : "Continue Stripe Connect payout setup from Wallet.");
        return load();
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not refresh Stripe Connect payout status"));
  }, [user?.id, params]);

  useEffect(() => {
    if (!user) return;
    if (params.get("setup") !== "success") return;
    void (async () => {
      setError("");
      setBannerTarget("payments");
      try {
        await api("/api/payments/methods/sync", {
          method: "POST",
          body: JSON.stringify({ sessionId: params.get("session_id") || undefined }),
        });
        setNotice("Payment method saved.");
        await load();
        const next = safeInternalPath(params.get("returnTo") || readReturnTo());
        if (next && next !== "/wallet") {
          consumeReturnTo();
          navigate(next, { replace: true });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not sync the saved payment method");
      }
    })();
  }, [user?.id, params, navigate]);

  useEffect(() => {
    if (!error && !notice) return;
    const target = bannerTarget === "payouts" ? payoutBannerRef.current : paymentBannerRef.current;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error, notice, bannerTarget]);

  if (authLoading) {
    return (
      <div className="card">
        <h1>Wallet</h1>
        <p>Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card">
        <h1>Wallet</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function savePaymentCard(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBannerTarget("payments");
    try {
      await api("/api/payments/methods/card", {
        method: "POST",
        body: JSON.stringify({ cardholderName, cardNumber, expiry, cvc }),
      });
      setCardNumber("");
      setExpiry("");
      setCvc("");
      setNotice("Debit card saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that card");
    }
  }

  function setupReturnBody() {
    if (returnTo) rememberReturnTo(returnTo);
    return returnTo ? { returnTo } : {};
  }

  async function startStripeCardSetup() {
    setError("");
    setNotice("");
    setBannerTarget("payments");
    setSavingSetup(true);
    try {
      const data = await api<{ url: string }>("/api/payments/methods/setup-session", {
        method: "POST",
        body: JSON.stringify({ methodType: "card", ...setupReturnBody() }),
      });
      if (!data.url) throw new Error("Stripe did not return a setup link");
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Stripe card setup");
    } finally {
      setSavingSetup(false);
    }
  }

  async function linkHirerBank(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBannerTarget("payments");
    try {
      await api("/api/payments/methods/bank", {
        method: "POST",
        body: JSON.stringify({
          accountHolderName,
          routingNumber,
          accountNumber,
          confirmAccountNumber,
          accountType,
          country: bankCountry,
        }),
      });
      setRoutingNumber("");
      setAccountNumber("");
      setConfirmAccountNumber("");
      setNotice("Bank account saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link bank account");
    }
  }

  async function savePayoutMethod(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBannerTarget("payouts");
    setSavingPayout(true);
    try {
      const useCardPayout = !stripeEnabled && payoutMethodType === "card";
      const data = await api<{ user: SessionUser }>(
        useCardPayout ? "/api/payments/payouts/card" : "/api/payments/payouts/bank",
        {
          method: "POST",
          body: JSON.stringify(
            useCardPayout
              ? {
                  cardholderName: payoutCardName,
                  cardNumber: payoutCardNumber,
                  expiry: payoutExpiry,
                  cvc: payoutCvc,
                  country: payoutCountry,
                  cashtag,
                }
              : {
                  accountHolderName: payoutHolderName,
                  routingNumber: payoutRouting,
                  accountNumber: payoutAccount,
                  confirmAccountNumber: payoutConfirm,
                  accountType: payoutAccountType,
                  country: payoutCountry,
                  cashtag,
                },
          ),
        },
      );
      setUser(data.user);
      setPayoutRouting("");
      setPayoutAccount("");
      setPayoutConfirm("");
      setPayoutCardNumber("");
      setPayoutExpiry("");
      setPayoutCvc("");
      setNotice(payoutMethodType === "card" ? "Payout debit card saved." : "Payout bank account saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that payout method");
    } finally {
      setSavingPayout(false);
    }
  }

  const displayCurrency = user.currency || "USD";
  const displayLocale = localeForCountry(user.country);
  const linkedPayout = payoutMethodLabel(user, earnings);

  return (
    <div className="stack wallet-page">
      <div className="card wallet-hero">
        <h1>Wallet</h1>
        <div className="royal-divider" aria-hidden="true"><DividerGem /></div>
        <p>Hirers can pay with a card, Apple Pay, Google Pay, Stripe Link, or a linked local bank account. Helpers can receive payouts to a bank account or debit card. Job funds stay in Protected Payment, held until you approve after arrival PIN, completion proof, and hirer sign-off.</p>
        {returnTo ? <p><Link className="btn secondary" to={returnTo}>Return to your booking</Link></p> : null}
      </div>

      <div className="card">
        <h2>Payment methods</h2>
        <div ref={paymentBannerRef}>
          {bannerTarget !== "payouts" && error && <div className="error">{error}</div>}
          {bannerTarget !== "payouts" && notice && <div className="notice">{notice}</div>}
        </div>
        {methods.length === 0 && (
          <div className="empty-state">
            <h3>No payment methods yet</h3>
            <p className="muted">Add a card, Apple Pay, Google Pay, or bank account to hire helpers. Bunny stores only brand and last 4.</p>
          </div>
        )}
        {methods.map((method) => (
          <div key={method.id} className="spread" style={{ marginBottom: 8 }}>
            <span>{methodLabel(method)} {method.isDemo ? "(demo)" : ""}</span>
            <button
              className="btn secondary"
              onClick={async () => {
                setError("");
                try {
                  await api(`/api/payments/methods/${method.id}`, { method: "DELETE" });
                  setNotice("Payment method removed.");
                  await load();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not remove that payment method");
                }
              }}
            >
              Remove
            </button>
          </div>
        ))}
        {demoEnabled && (
          <div className="row">
            <button
              className="btn"
              onClick={async () => {
                setError("");
                try {
                  await api("/api/payments/methods/demo", { method: "POST", body: JSON.stringify({ type: "card" }) });
                  await load();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not add a demo card");
                }
              }}
            >
              Add demo card
            </button>
            {user.country === "US" && (
              <button
                className="btn secondary"
                onClick={async () => {
                  setError("");
                  try {
                    await api("/api/payments/methods/demo", { method: "POST", body: JSON.stringify({ type: "cashapp" }) });
                    await load();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not add Cash App Pay");
                  }
                }}
              >
                Add demo Cash App Pay
              </button>
            )}
          </div>
        )}
        <div className="wallet-grid" style={{ marginTop: 16 }}>
          {!paymentsReady ? (
            <div>
              <h3>Save card, Apple Pay, or Google Pay</h3>
              <p className="muted">Loading payment options…</p>
            </div>
          ) : stripeEnabled ? (
            <div>
              <h3>Save card, Apple Pay, or Google Pay</h3>
              <p className="muted">Cards, Apple Pay, Google Pay, and Stripe Link are saved securely through Stripe Checkout. Bunny stores only the brand and last 4 digits.</p>
              <button className="btn" type="button" disabled={savingSetup} onClick={() => void startStripeCardSetup()}>
                {savingSetup ? "Opening Stripe…" : "Add card, Apple Pay, or Google Pay"}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void savePaymentCard(e)}>
              <h3>Save debit card</h3>
              <p className="muted">Bunny stores only the card brand and last 4 digits. Full card numbers and CVC stay in this demo form and are never saved.</p>
              <label className="field">Cardholder name<input required value={cardholderName} onChange={(e) => setCardholderName(e.target.value)} autoComplete="cc-name" /></label>
              <label className="field">Card number<input required inputMode="numeric" value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} autoComplete="cc-number" placeholder="Card number" /></label>
              <label className="field">Expiration (MM/YY)<input required value={expiry} onChange={(e) => setExpiry(e.target.value)} autoComplete="cc-exp" placeholder="MM/YY" /></label>
              <label className="field">CVC<input required inputMode="numeric" value={cvc} onChange={(e) => setCvc(e.target.value)} autoComplete="cc-csc" maxLength={4} /></label>
              <button className="btn" type="submit">Save debit card</button>
            </form>
          )}
          <form onSubmit={linkHirerBank}>
            <h3>Link bank account</h3>
            <p className="muted">
              Enter the full routing and account numbers. Bunny stores only the bank name and last 4 digits after Stripe tokenization.
              Rail: {bankRailLabel(bankRailForCountry(bankCountry))}.
            </p>
            <div className="field">
              <span id="wallet-bank-country-label">Country</span>
              <CountrySelect labelledBy="wallet-bank-country-label" value={bankCountry} onChange={setBankCountry} />
            </div>
            <label className="field">Account holder name<input required value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} /></label>
            <label className="field">Routing number<input required inputMode="numeric" maxLength={9} value={routingNumber} onChange={(e) => setRoutingNumber(e.target.value)} placeholder="9 digits" /></label>
            <label className="field">Account number<input required inputMode="numeric" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} /></label>
            <label className="field">Confirm account number<input required inputMode="numeric" value={confirmAccountNumber} onChange={(e) => setConfirmAccountNumber(e.target.value)} /></label>
            <label className="field">Account type
              <select value={accountType} onChange={(e) => setAccountType(e.target.value as "checking" | "savings")}>
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
              </select>
            </label>
            <button className="btn" type="submit">Link Bank Account</button>
          </form>
        </div>
        {stripeEnabled && (
          <div className="row" style={{ marginTop: 10 }}>
            <button
              className="btn"
              disabled={savingSetup || linkingBank}
              onClick={async () => {
                setError("");
                setNotice("");
                setBannerTarget("payments");
                setSavingSetup(true);
                try {
                  const data = await api<{ url: string }>("/api/payments/methods/setup", {
                    method: "POST",
                    body: JSON.stringify(setupReturnBody()),
                  });
                  if (!data.url) throw new Error("Stripe did not return a setup link");
                  window.location.href = data.url;
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not start Stripe card or bank setup");
                } finally {
                  setSavingSetup(false);
                }
              }}
            >
              {savingSetup ? "Opening Stripe…" : "Save card or bank with Stripe"}
            </button>
            <button
              className="btn secondary"
              disabled={savingSetup || linkingBank}
              onClick={async () => {
                setError("");
                setNotice("");
                setBannerTarget("payments");
                setLinkingBank(true);
                try {
                  const data = await api<{ url: string }>("/api/payments/methods/bank/setup", {
                    method: "POST",
                    body: JSON.stringify(setupReturnBody()),
                  });
                  if (!data.url) throw new Error("Stripe did not return a bank setup link");
                  window.location.href = data.url;
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not start Stripe bank account setup");
                } finally {
                  setLinkingBank(false);
                }
              }}
            >
              {linkingBank ? "Opening Stripe…" : "Link Bank Account"}
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Payouts</h2>
        <p className="muted">Any signed-in helper can save a payout bank account or debit card. Membership is still required to message, offer, or hire.</p>
        <p className="muted">Status: {earnings?.payoutAccountStatus || user.payoutAccountStatus}</p>
        {linkedPayout ? <p>{linkedPayout}</p> : null}
        {(user.payoutAccountStatus !== "none" || user.payoutBankName || user.payoutBankNickname) && (
          <button
            className="btn danger"
            type="button"
            disabled={removingPayout}
            onClick={async () => {
              setError("");
              setNotice("");
              setBannerTarget("payouts");
              setRemovingPayout(true);
              try {
                const data = await api<{ user: SessionUser }>("/api/payments/payouts", { method: "DELETE" });
                setUser(data.user);
                setNotice("Payout method removed.");
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not remove that payout method");
              } finally {
                setRemovingPayout(false);
              }
            }}
          >
            {removingPayout ? "Removing…" : "Remove payout method"}
          </button>
        )}
        <div style={{ height: 12 }} />
        {!paymentsReady ? (
          <p className="muted">Loading payout options…</p>
        ) : stripeEnabled ? (
          <>
            <h3>Add a debit card for payouts</h3>
            <p className="muted">Payout debit cards are added securely in Stripe Express onboarding. Bunny stores only the card brand and last 4 digits.</p>
            <form onSubmit={savePayoutMethod}>
              <h3>Add Bank Account for Payouts</h3>
              <p className="muted">Enter full bank details. Bunny stores only the bank name and last 4 digits.</p>
              <div className="field">
                <span id="wallet-payout-country-label">Country</span>
                <CountrySelect labelledBy="wallet-payout-country-label" value={payoutCountry} onChange={setPayoutCountry} />
              </div>
              <label className="field">Account holder name<input required value={payoutHolderName} onChange={(e) => setPayoutHolderName(e.target.value)} /></label>
              <label className="field">Routing number<input required inputMode="numeric" maxLength={9} value={payoutRouting} onChange={(e) => setPayoutRouting(e.target.value)} /></label>
              <label className="field">Account number<input required inputMode="numeric" value={payoutAccount} onChange={(e) => setPayoutAccount(e.target.value)} /></label>
              <label className="field">Confirm account number<input required inputMode="numeric" value={payoutConfirm} onChange={(e) => setPayoutConfirm(e.target.value)} /></label>
              <label className="field">Account type
                <select value={payoutAccountType} onChange={(e) => setPayoutAccountType(e.target.value as "checking" | "savings")}>
                  <option value="checking">Checking</option>
                  <option value="savings">Savings</option>
                </select>
              </label>
              {user.country === "US" && (
                <label className="field">Optional $cashtag<input value={cashtag} onChange={(e) => setCashtag(e.target.value)} /></label>
              )}
              <button className="btn" type="submit" disabled={savingPayout}>
                {savingPayout ? "Saving…" : "Save bank account for payouts"}
              </button>
            </form>
          </>
        ) : (
        <form onSubmit={savePayoutMethod}>
          <h3>Add Bank Account or Debit Card for Payouts</h3>
          <p className="muted">Enter full bank or debit card details. Bunny stores only brand or bank name and last 4 digits.</p>
          <div className="row" style={{ marginBottom: 12 }}>
            <button
              className={payoutMethodType === "bank" ? "btn" : "btn secondary"}
              type="button"
              onClick={() => setPayoutMethodType("bank")}
            >
              Bank account
            </button>
            <button
              className={payoutMethodType === "card" ? "btn" : "btn secondary"}
              type="button"
              onClick={() => setPayoutMethodType("card")}
            >
              Debit card
            </button>
          </div>
          <div className="field">
            <span id="wallet-payout-country-label">Country</span>
            <CountrySelect labelledBy="wallet-payout-country-label" value={payoutCountry} onChange={setPayoutCountry} />
          </div>
          {payoutMethodType === "bank" ? (
            <>
              <label className="field">Account holder name<input required value={payoutHolderName} onChange={(e) => setPayoutHolderName(e.target.value)} /></label>
              <label className="field">Routing number<input required inputMode="numeric" maxLength={9} value={payoutRouting} onChange={(e) => setPayoutRouting(e.target.value)} /></label>
              <label className="field">Account number<input required inputMode="numeric" value={payoutAccount} onChange={(e) => setPayoutAccount(e.target.value)} /></label>
              <label className="field">Confirm account number<input required inputMode="numeric" value={payoutConfirm} onChange={(e) => setPayoutConfirm(e.target.value)} /></label>
              <label className="field">Account type
                <select value={payoutAccountType} onChange={(e) => setPayoutAccountType(e.target.value as "checking" | "savings")}>
                  <option value="checking">Checking</option>
                  <option value="savings">Savings</option>
                </select>
              </label>
            </>
          ) : (
            <>
              <label className="field">Cardholder name<input required value={payoutCardName} onChange={(e) => setPayoutCardName(e.target.value)} /></label>
              <label className="field">Card number<input required inputMode="numeric" value={payoutCardNumber} onChange={(e) => setPayoutCardNumber(e.target.value)} /></label>
              <label className="field">Expiration (MM/YY)<input required value={payoutExpiry} onChange={(e) => setPayoutExpiry(e.target.value)} placeholder="MM/YY" /></label>
              <label className="field">CVC<input required inputMode="numeric" maxLength={4} value={payoutCvc} onChange={(e) => setPayoutCvc(e.target.value)} /></label>
            </>
          )}
          {user.country === "US" && (
            <label className="field">Optional $cashtag<input value={cashtag} onChange={(e) => setCashtag(e.target.value)} /></label>
          )}
          <button className="btn" type="submit" disabled={savingPayout}>
            {savingPayout ? "Saving…" : payoutMethodType === "card" ? "Save debit card for payouts" : "Save bank account for payouts"}
          </button>
        </form>
        )}
        {stripeEnabled && (
          <button
            className="btn"
            style={{ marginTop: 10 }}
            disabled={connecting}
            onClick={async () => {
              setError("");
              setNotice("");
              setBannerTarget("payouts");
              setConnecting(true);
              try {
                const data = await api<{ url: string }>("/api/payments/payouts/connect", { method: "POST" });
                if (!data.url) throw new Error("Stripe Connect did not return an onboarding link");
                window.location.href = data.url;
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not start Stripe Connect payout setup");
              } finally {
                setConnecting(false);
              }
            }}
          >
            {connecting ? "Opening Stripe Connect…" : "Connect Stripe Express payouts"}
          </button>
        )}
        <div ref={payoutBannerRef} style={{ marginTop: 10 }}>
          {bannerTarget === "payouts" && error && <div className="error">{error}</div>}
          {bannerTarget === "payouts" && notice && <div className="notice">{notice}</div>}
        </div>
      </div>

      {earnings && (
        <div className="card">
          <h2>Earnings</h2>
          <p>Pending {formatMoney(earnings.pendingTotal, displayCurrency, displayLocale)} · Paid out {formatMoney(earnings.paidTotal, displayCurrency, displayLocale)}</p>
          {earnings.pending.map((item) => (
            <p key={item.id}>{item.jobTitle}: {formatMoney(item.amount, item.currency)} held</p>
          ))}
          {earnings.paid.map((item) => (
            <p key={item.id}>{item.jobTitle}: {formatMoney(item.amount, item.currency)} paid · {item.receiptNumber}</p>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Receipts</h2>
        {receipts.map((item) => (
          <p key={item.id}>
            {item.receiptNumber}: {item.jobTitle} · {formatMoney(item.amount, item.currency)} · {item.status} · {item.hirerName} → {item.workerName}
          </p>
        ))}
      </div>
    </div>
  );
}
