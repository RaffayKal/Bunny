import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import { readReturnTo } from "../lib/drafts";
import { CountrySelect } from "../components/CountrySelect";

function methodLabel(method: SavedPaymentMethod) {
  if (method.type === "bank_account" || method.type === "us_bank_account") {
    const kind = method.accountType ? `${method.accountType} ` : "";
    const rail = method.rail ? ` · ${bankRailLabel(method.rail)}` : "";
    const country = method.country ? ` · ${method.country}` : "";
    return `${method.bankName || method.brand} · ${kind}•••• ${method.last4}${rail}${country}`;
  }
  if (method.type === "cashapp") return `${method.brand} · Cash App Pay`;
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
  const { user, setUser } = useAuth();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo") || readReturnTo();
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [receipts, setReceipts] = useState<JobPaymentDto[]>([]);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [cashtag, setCashtag] = useState(user?.payoutCashtag || "");
  const [bankCountry, setBankCountry] = useState(user?.country || "US");
  const [bankName, setBankName] = useState("");
  const [accountType, setAccountType] = useState<"checking" | "savings">("checking");
  const [last4, setLast4] = useState("");
  const [payoutMethodType, setPayoutMethodType] = useState<"bank" | "card">("bank");
  const [payoutCountry, setPayoutCountry] = useState(user?.country || "US");
  const [payoutBankName, setPayoutBankName] = useState("");
  const [payoutAccountType, setPayoutAccountType] = useState<"checking" | "savings">("checking");
  const [payoutLast4, setPayoutLast4] = useState("");
  const [payoutCardBrand, setPayoutCardBrand] = useState("Visa");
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
        await api("/api/payments/methods/sync", { method: "POST" });
        setNotice("Payment method saved.");
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not sync the saved payment method");
      }
    })();
  }, [user?.id, params]);

  useEffect(() => {
    if (!error && !notice) return;
    const target = bannerTarget === "payouts" ? payoutBannerRef.current : paymentBannerRef.current;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error, notice, bannerTarget]);

  if (!user) {
    return (
      <div className="card">
        <h1>Wallet</h1>
        <Link className="btn" to="/login">Sign in</Link>
      </div>
    );
  }

  async function linkHirerBank(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/api/payments/methods/demo/bank", {
        method: "POST",
        body: JSON.stringify({
          bankName,
          accountType,
          last4,
          country: bankCountry,
          rail: bankRailForCountry(bankCountry),
        }),
      });
      setBankName("");
      setLast4("");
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
      const data = await api<{ user: SessionUser }>("/api/payments/payouts/method", {
        method: "POST",
        body: JSON.stringify(
          payoutMethodType === "bank"
            ? {
                methodType: "bank",
                bankName: payoutBankName,
                accountType: payoutAccountType,
                last4: payoutLast4,
                country: payoutCountry,
                rail: bankRailForCountry(payoutCountry),
                cashtag,
              }
            : {
                methodType: "card",
                cardBrand: payoutCardBrand,
                last4: payoutLast4,
                country: payoutCountry,
                cashtag,
              },
        ),
      });
      setUser(data.user);
      setPayoutBankName("");
      setPayoutLast4("");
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
    <div className="stack">
      <div className="card">
        <h1>Wallet</h1>
        <p>Hirers can pay with a card or a linked local bank account. Helpers can receive payouts to a bank account or debit card. Job funds stay in Protected Payment, held until you approve after arrival PIN, completion proof, and hirer sign-off.</p>
        {returnTo ? <p><Link className="btn secondary" to={returnTo}>Return to your booking</Link></p> : null}
      </div>

      <div className="card">
        <h2>Payment methods</h2>
        <div ref={paymentBannerRef}>
          {bannerTarget !== "payouts" && error && <div className="error">{error}</div>}
          {bannerTarget !== "payouts" && notice && <div className="notice">{notice}</div>}
        </div>
        {methods.length === 0 && <p className="muted">No payment methods yet.</p>}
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
        {demoEnabled && (
          <form onSubmit={linkHirerBank} style={{ marginTop: 16 }}>
            <h3>Link Bank Account</h3>
            <p className="muted">
              Only bank name, country, rail ({bankRailLabel(bankRailForCountry(bankCountry))}), and last 4 digits are stored.
              Full account numbers, IBANs, and sort codes are never saved.
            </p>
            <div className="field">
              <span id="wallet-bank-country-label">Country</span>
              <CountrySelect labelledBy="wallet-bank-country-label" value={bankCountry} onChange={setBankCountry} />
            </div>
            <label className="field">Bank name<input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Chase, Barclays, or local bank" /></label>
            <label className="field">Account type
              <select value={accountType} onChange={(e) => setAccountType(e.target.value as "checking" | "savings")}>
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
              </select>
            </label>
            <label className="field">Last 4 digits<input value={last4} onChange={(e) => setLast4(e.target.value)} maxLength={4} placeholder="4321" /></label>
            <button className="btn" type="submit">Link Bank Account</button>
          </form>
        )}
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
                  const data = await api<{ url: string }>("/api/payments/methods/setup", { method: "POST" });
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
                  const data = await api<{ url: string }>("/api/payments/methods/bank/setup", { method: "POST" });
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
        <form onSubmit={savePayoutMethod}>
          <h3>Add Bank Account or Debit Card for Payouts</h3>
          <p className="muted">Only display details are saved. Routing numbers, IBANs, sort codes, full account numbers, and full card numbers are never stored.</p>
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
              <label className="field">Bank name<input value={payoutBankName} onChange={(e) => setPayoutBankName(e.target.value)} placeholder="Local bank" /></label>
              <label className="field">Account type
                <select value={payoutAccountType} onChange={(e) => setPayoutAccountType(e.target.value as "checking" | "savings")}>
                  <option value="checking">Checking</option>
                  <option value="savings">Savings</option>
                </select>
              </label>
            </>
          ) : (
            <label className="field">Card brand
              <select value={payoutCardBrand} onChange={(e) => setPayoutCardBrand(e.target.value)}>
                <option value="Visa">Visa</option>
                <option value="Mastercard">Mastercard</option>
                <option value="Debit">Debit</option>
              </select>
            </label>
          )}
          <label className="field">Last 4 digits<input value={payoutLast4} onChange={(e) => setPayoutLast4(e.target.value)} maxLength={4} inputMode="numeric" placeholder="6789" required /></label>
          {user.country === "US" && (
            <label className="field">Optional $cashtag<input value={cashtag} onChange={(e) => setCashtag(e.target.value)} /></label>
          )}
          <button className="btn" type="submit" disabled={savingPayout}>
            {savingPayout ? "Saving…" : payoutMethodType === "card" ? "Save debit card for payouts" : "Save bank account for payouts"}
          </button>
        </form>
        {stripeEnabled && (
          <button
            className="btn secondary"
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
