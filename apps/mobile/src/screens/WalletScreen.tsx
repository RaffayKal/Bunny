import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Text, TextInput } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import {
  bankRailForCountry,
  bankRailLabel,
  formatMoney,
  type EarningsSummary,
  type JobPaymentDto,
  type SavedPaymentMethod,
  type SessionUser,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

function methodLabel(method: SavedPaymentMethod) {
  if (method.type === "bank_account" || method.type === "us_bank_account") {
    return `${method.bankName || method.brand} ${method.accountType || ""} •••• ${method.last4} · ${bankRailLabel(method.rail)} · ${method.country}`.trim();
  }
  return `${method.brand} ${method.last4}`;
}

export function WalletScreen({ navigation }: { navigation: any }) {
  const { user, setUser } = useAuth();
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [receipts, setReceipts] = useState<JobPaymentDto[]>([]);
  const [cashtag, setCashtag] = useState(user?.payoutCashtag || "");
  const [bankCountry, setBankCountry] = useState(user?.country || "US");
  const [bankName, setBankName] = useState("");
  const [accountType, setAccountType] = useState<"checking" | "savings">("checking");
  const [last4, setLast4] = useState("");
  const [payoutCountry, setPayoutCountry] = useState(user?.country || "US");
  const [payoutBankName, setPayoutBankName] = useState("");
  const [payoutAccountType, setPayoutAccountType] = useState<"checking" | "savings">("checking");
  const [payoutLast4, setPayoutLast4] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    const methodData = await api<{ methods: SavedPaymentMethod[] }>("/api/payments/methods");
    setMethods(methodData.methods);
    const earn = await api<{ earnings: EarningsSummary }>("/api/payments/earnings");
    setEarnings(earn.earnings);
    const rec = await api<{ receipts: JobPaymentDto[] }>("/api/payments/receipts");
    setReceipts(rec.receipts);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!user) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text style={ui.title}>Wallet</Text>
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Login")}>
          <Text style={ui.btnText}>Sign in</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Wallet</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Text style={ui.h2}>Payment methods</Text>
      {methods.map((method) => (
        <Pressable
          key={method.id}
          style={ui.btnSecondary}
          onPress={async () => {
            setError("");
            try {
              await api(`/api/payments/methods/${method.id}`, { method: "DELETE" });
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not remove that payment method");
            }
          }}
        >
          <Text style={ui.btnSecondaryText}>Remove {methodLabel(method)}</Text>
        </Pressable>
      ))}
      <Pressable
        style={ui.btn}
        onPress={async () => {
          setError("");
          try {
            await api("/api/payments/methods/demo", { method: "POST", body: JSON.stringify({ type: "card" }) });
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not add a demo card");
          }
        }}
      >
        <Text style={ui.btnText}>Add demo card</Text>
      </Pressable>
      {user.country === "US" ? (
        <Pressable
          style={ui.btnSecondary}
          onPress={async () => {
            setError("");
            try {
              await api("/api/payments/methods/demo", { method: "POST", body: JSON.stringify({ type: "cashapp" }) });
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not add Cash App Pay");
            }
          }}
        >
          <Text style={ui.btnSecondaryText}>Add demo Cash App Pay</Text>
        </Pressable>
      ) : null}
      <Text style={ui.h2}>Link Bank Account</Text>
      <Text style={ui.muted}>
        Saves bank name, country, rail ({bankRailLabel(bankRailForCountry(bankCountry))}), and last 4 only.
      </Text>
      <CountryPicker value={bankCountry} onChange={setBankCountry} />
      <TextInput style={ui.input} placeholder="Bank name" value={bankName} onChangeText={setBankName} />
      <Pressable style={ui.btnSecondary} onPress={() => setAccountType(accountType === "checking" ? "savings" : "checking")}>
        <Text style={ui.btnSecondaryText}>Account type: {accountType}</Text>
      </Pressable>
      <TextInput style={ui.input} placeholder="Last 4 digits" keyboardType="number-pad" maxLength={4} value={last4} onChangeText={setLast4} />
      <Pressable
        style={ui.btn}
        onPress={async () => {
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
        }}
      >
        <Text style={ui.btnText}>Link Bank Account</Text>
      </Pressable>
      {earnings?.stripeConnectEnabled ? (
        <>
          <Pressable
            style={ui.btnSecondary}
            onPress={async () => {
              const data = await api<{ url: string }>("/api/payments/methods/setup", { method: "POST" });
              if (data.url) await Linking.openURL(data.url);
            }}
          >
            <Text style={ui.btnSecondaryText}>Save Stripe payment method</Text>
          </Pressable>
          <Pressable
            style={ui.btnSecondary}
            onPress={async () => {
              const data = await api<{ url: string }>("/api/payments/methods/bank/setup", { method: "POST" });
              if (data.url) await Linking.openURL(data.url);
            }}
          >
            <Text style={ui.btnSecondaryText}>Link Bank Account with Stripe</Text>
          </Pressable>
        </>
      ) : null}

      <Text style={ui.h2}>Payouts</Text>
      <Text style={ui.muted}>Any signed-in helper can link a payout account. Membership is still required to message, offer, or hire.</Text>
      <Text>Status: {earnings?.payoutAccountStatus}</Text>
      {earnings?.payoutBankName ? (
        <Text>
          Linked bank: {earnings.payoutBankName}
          {earnings.payoutAccountType ? ` · ${earnings.payoutAccountType}` : ""}
          {earnings.payoutLast4 ? ` · •••• ${earnings.payoutLast4}` : ""}
          {earnings.payoutRail ? ` · ${bankRailLabel(earnings.payoutRail)}` : ""}
          {earnings.payoutCountry ? ` · ${earnings.payoutCountry}` : ""}
        </Text>
      ) : null}
      {(user.payoutAccountStatus !== "none" || user.payoutBankName || earnings?.payoutBankName) ? (
        <Pressable
          style={ui.btnSecondary}
          onPress={async () => {
            setError("");
            try {
              const data = await api<{ user: SessionUser }>("/api/payments/payouts", { method: "DELETE" });
              setUser(data.user);
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not remove that payout method");
            }
          }}
        >
          <Text style={ui.btnSecondaryText}>Remove payout method</Text>
        </Pressable>
      ) : null}
      <Text style={ui.h2}>Link Bank Account for Payouts</Text>
      <CountryPicker value={payoutCountry} onChange={setPayoutCountry} />
      <TextInput style={ui.input} placeholder="Bank name" value={payoutBankName} onChangeText={setPayoutBankName} />
      <Pressable
        style={ui.btnSecondary}
        onPress={() => setPayoutAccountType(payoutAccountType === "checking" ? "savings" : "checking")}
      >
        <Text style={ui.btnSecondaryText}>Account type: {payoutAccountType}</Text>
      </Pressable>
      <TextInput
        style={ui.input}
        placeholder="Last 4 digits"
        keyboardType="number-pad"
        maxLength={4}
        value={payoutLast4}
        onChangeText={setPayoutLast4}
      />
      {user.country === "US" ? (
        <TextInput style={ui.input} placeholder="$cashtag" value={cashtag} onChangeText={setCashtag} />
      ) : null}
      <Pressable
        style={ui.btn}
        onPress={async () => {
          setError("");
          try {
            const data = await api<{ user: SessionUser }>("/api/payments/payouts/method", {
              method: "POST",
              body: JSON.stringify({
                methodType: "bank",
                bankName: payoutBankName,
                accountType: payoutAccountType,
                last4: payoutLast4,
                country: payoutCountry,
                rail: bankRailForCountry(payoutCountry),
                cashtag,
              }),
            });
            setUser(data.user);
            await load();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not link payout bank");
          }
        }}
      >
        <Text style={ui.btnText}>Link Bank Account for Payouts</Text>
      </Pressable>
      {earnings?.stripeConnectEnabled ? (
        <Pressable
          style={ui.btnSecondary}
          onPress={async () => {
            setError("");
            try {
              const data = await api<{ url: string }>("/api/payments/payouts/connect", { method: "POST" });
              if (!data.url) throw new Error("Stripe Connect did not return an onboarding link");
              await Linking.openURL(data.url);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not start Stripe Connect payout setup");
            }
          }}
        >
          <Text style={ui.btnSecondaryText}>Connect Stripe Express</Text>
        </Pressable>
      ) : null}

      <Text style={ui.h2}>Earnings</Text>
      <Text>
        Pending {formatMoney(earnings?.pendingTotal ?? 0, user.currency)} · Paid {formatMoney(earnings?.paidTotal ?? 0, user.currency)}
      </Text>
      {receipts.map((item) => (
        <Text key={item.id}>{item.receiptNumber}: {item.jobTitle} · {formatMoney(item.amount, item.currency)} · {item.status}</Text>
      ))}
    </ScrollView>
  );
}
