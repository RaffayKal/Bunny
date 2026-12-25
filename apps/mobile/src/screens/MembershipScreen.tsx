import { useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Text } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { formatMoney, type MembershipInfo, type SavedPaymentMethod, type SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useMembershipPrice } from "../lib/membershipPrice";
import { getStoreBillingAdapter, storeBillingLabel } from "../lib/storeBilling";
import { ui } from "./ui";

export function MembershipScreen({ navigation }: { navigation: any }) {
  const { user, setUser } = useAuth();
  const livePrice = useMembershipPrice();
  const [info, setInfo] = useState<MembershipInfo | null>(null);
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [methodType, setMethodType] = useState<"card" | "bank_account" | "cashapp">("card");
  const [selectedMethodId, setSelectedMethodId] = useState("");
  const [error, setError] = useState("");
  const storeBilling = getStoreBillingAdapter();

  const load = useCallback(async () => {
    if (!user) return;
    const data = await api<{ membership: MembershipInfo }>("/api/membership");
    setInfo(data.membership);
    try {
      const methodData = await api<{ methods: SavedPaymentMethod[] }>("/api/payments/methods");
      setMethods(methodData.methods);
    } catch {
      setMethods([]);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  const priceLabel = livePrice.priceLabel || info?.priceLabel || "$0.99/month";
  const priceUsd = livePrice.priceUsd || priceLabel.replace("/month", " USD/month");
  const priceUsdWithTax = livePrice.priceUsdWithTax || `${priceUsd} + applicable taxes and any legally required fees`;

  if (!user) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text style={ui.title}>Membership</Text>
        <Text>{priceUsdWithTax}</Text>
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Login")}>
          <Text style={ui.btnText}>Sign in</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Membership</Text>
      <Text>{priceUsdWithTax}</Text>
      <Text>Status: {info?.active ? "Active" : info?.status || user.membershipStatus}</Text>
      <Text style={ui.muted}>
        {storeBilling.configured
          ? `Membership is ${priceUsdWithTax} and can be billed through ${storeBillingLabel()}. The ${priceUsd} base price does not include taxes or government or regulatory fees. Job bookings stay on Stripe Protected Payment.`
          : `Pay ${priceUsdWithTax} in the app. The ${priceUsd} base price does not include taxes or government or regulatory fees. Job bookings stay on Stripe Protected Payment.`}
      </Text>
      <Pressable onPress={() => navigation.navigate("Terms")}><Text style={ui.muted}>Terms of Service</Text></Pressable>
      <Pressable onPress={() => navigation.navigate("Privacy")}><Text style={ui.muted}>Privacy Policy · membership renews monthly until you cancel</Text></Pressable>
      {error ? <Text style={ui.error}>{error}</Text> : null}

      {info && !info.active && storeBilling.configured ? (
        <>
          <Pressable
            style={ui.btn}
            onPress={async () => {
              setError("");
              try {
                const result = await storeBilling.purchaseMembership(user.id);
                if ("fallback" in result) {
                  setError(result.reason);
                  return;
                }
                setUser(result.user);
                setInfo(result.membership);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not start store billing");
              }
            }}
          >
            <Text style={ui.btnText}>Subscribe with {storeBillingLabel()}</Text>
          </Pressable>
          <Pressable
            style={ui.btnSecondary}
            onPress={async () => {
              setError("");
              try {
                const result = await storeBilling.restorePurchases(user.id);
                if ("fallback" in result) {
                  setError(result.reason);
                  return;
                }
                setUser(result.user);
                setInfo(result.membership);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not restore store purchases");
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>Restore store purchases</Text>
          </Pressable>
        </>
      ) : null}

      {info && !info.active && !storeBilling.configured ? (
        <Pressable
          style={ui.btn}
          onPress={async () => {
            setError("");
            try {
              if (info.stripeEnabled) {
                const data = await api<{ url: string }>("/api/membership/stripe/checkout", { method: "POST" });
                if (data.url) await Linking.openURL(data.url);
                return;
              }
              setCheckoutOpen(true);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not start checkout");
            }
          }}
        >
          <Text style={ui.btnText}>Pay {priceLabel} in-app</Text>
        </Pressable>
      ) : null}

      {checkoutOpen && info && !info.active ? (
        <>
          <Text style={ui.h2}>In-app checkout</Text>
          {methods.map((method) => (
            <Pressable key={method.id} style={ui.btnSecondary} onPress={() => setSelectedMethodId(method.id)}>
              <Text style={ui.btnSecondaryText}>
                {selectedMethodId === method.id ? "✓ " : ""}
                {method.brand || method.bankName} · •••• {method.last4}
              </Text>
            </Pressable>
          ))}
          {(["card", "bank_account", "cashapp"] as const).map((type) => (
            <Pressable
              key={type}
              style={ui.btnSecondary}
              onPress={() => {
                setSelectedMethodId("");
                setMethodType(type);
              }}
            >
              <Text style={ui.btnSecondaryText}>
                {!selectedMethodId && methodType === type ? "✓ " : ""}
                {type === "card" ? "Quick card checkout" : type === "bank_account" ? "Quick bank checkout" : "Quick Cash App Pay checkout"}
              </Text>
            </Pressable>
          ))}
          <Pressable
            style={ui.btn}
            onPress={async () => {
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
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not complete payment");
              }
            }}
          >
            <Text style={ui.btnText}>Pay {priceLabel.replace("/month", "")} and activate</Text>
          </Pressable>
        </>
      ) : null}

      {info?.receipts?.map((receipt) => (
        <Text key={receipt.id}>
          {receipt.receiptNumber || receipt.referenceCode}: {formatMoney(receipt.amount, receipt.currency || "USD", "en-US")} · {receipt.methodLabel || receipt.source}
        </Text>
      ))}

      {info?.active ? (
        <Pressable
          style={ui.btnSecondary}
          onPress={async () => {
            const data = await api<{ user: SessionUser }>("/api/membership/cancel", { method: "POST" });
            setUser(data.user);
            await load();
          }}
        >
          <Text style={ui.btnSecondaryText}>Cancel membership</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
