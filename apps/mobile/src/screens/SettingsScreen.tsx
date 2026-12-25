import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import type { SavedPaymentMethod, SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function SettingsScreen({ navigation }: { navigation: any }) {
  const { user, setUser } = useAuth();
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [availability, setAvailability] = useState(user?.availability || "");
  const [methods, setMethods] = useState<SavedPaymentMethod[]>([]);

  useEffect(() => {
    if (!user) return;
    void api<{ methods: SavedPaymentMethod[] }>("/api/payments/methods")
      .then((data) => setMethods(data.methods))
      .catch(() => setMethods([]));
  }, [user?.id]);

  if (!user) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text style={ui.title}>Account Settings</Text>
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Login")}>
          <Text style={ui.btnText}>Sign in</Text>
        </Pressable>
      </ScrollView>
    );
  }

  async function patch(payload: Record<string, unknown>, message: string) {
    try {
      const data = await api<{ user: SessionUser }>("/api/users/me/settings", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      setSaved(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update settings");
    }
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Account Settings</Text>
      {saved ? <Text style={ui.muted}>{saved}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Text style={ui.h2}>Offer Services</Text>
      <Pressable style={ui.btnSecondary} onPress={() => void patch({ offerServices: !user.offerServices }, user.offerServices ? "Offer Services is off." : "Offer Services is on. You can accept jobs.")}>
        <Text style={ui.btnSecondaryText}>{user.offerServices ? "Offering services" : "Turn on Offer Services"}</Text>
      </Pressable>
      <TextInput style={ui.input} value={availability} onChangeText={setAvailability} placeholder="Availability" />
      <Pressable style={ui.btnSecondary} onPress={() => void patch({ availability }, "Availability saved")}>
        <Text style={ui.btnSecondaryText}>Save availability</Text>
      </Pressable>
      <Text style={ui.h2}>Notifications</Text>
      <Pressable style={ui.btnSecondary} onPress={() => void patch({ notifyInApp: !user.notifyInApp }, "In-app notification setting saved")}>
        <Text style={ui.btnSecondaryText}>{user.notifyInApp ? "In-app notifications on" : "In-app notifications off"}</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => void patch({ notifyEmail: !user.notifyEmail }, "Email notification setting saved")}>
        <Text style={ui.btnSecondaryText}>{user.notifyEmail ? "Email notifications on" : "Email notifications off"}</Text>
      </Pressable>
      <Text style={ui.h2}>Payment and payout methods</Text>
      <Text style={ui.muted}>You can remove saved cards, bank accounts, and payout methods anytime.</Text>
      {methods.map((method) => (
        <Pressable
          key={method.id}
          style={ui.btnSecondary}
          onPress={async () => {
            try {
              await api(`/api/payments/methods/${method.id}`, { method: "DELETE" });
              setMethods((current) => current.filter((item) => item.id !== method.id));
              setSaved("Payment method removed");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not remove that payment method");
            }
          }}
        >
          <Text style={ui.btnSecondaryText}>Remove {method.bankName || method.brand} •••• {method.last4}</Text>
        </Pressable>
      ))}
      {(user.payoutAccountStatus !== "none" || user.payoutBankName || user.payoutBankNickname) ? (
        <Pressable
          style={ui.btnSecondary}
          onPress={async () => {
            try {
              const data = await api<{ user: SessionUser }>("/api/payments/payouts", { method: "DELETE" });
              setUser(data.user);
              setSaved("Payout method removed");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not remove that payout method");
            }
          }}
        >
          <Text style={ui.btnSecondaryText}>Delete payout method</Text>
        </Pressable>
      ) : (
        <Text style={ui.muted}>No payout method linked.</Text>
      )}
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Profile")}>
        <Text style={ui.btnSecondaryText}>Open full profile</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Partners")}>
        <Text style={ui.btnSecondaryText}>Advertise / Partners</Text>
      </Pressable>
    </ScrollView>
  );
}
