import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export type AvailabilityNotice = {
  id: string;
  type: "offer" | "booking_request" | "hire_interest" | "dating_interest" | "dating_match" | "verification_review";
  title: string;
  body: string;
  href: string;
  cta: string;
};

export function useAvailabilityAlerts() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AvailabilityNotice[]>([]);

  const refresh = useCallback(async () => {
    if (!user) {
      setCount(0);
      setItems([]);
      return;
    }
    const data = await api<{ count: number; items: AvailabilityNotice[] }>("/api/notifications");
    setCount(data.count);
    setItems(data.items);
  }, [user?.id, user?.membershipActive, user?.notifyInApp]);

  const dismiss = useCallback(async (id: string) => {
    await api("/api/notifications/dismiss", { method: "POST", body: JSON.stringify({ id }) });
    setItems((current) => current.filter((item) => item.id !== id));
    setCount((current) => Math.max(0, current - 1));
  }, []);

  const dismissAll = useCallback(async () => {
    await api("/api/notifications/dismiss-all", { method: "POST" });
    setItems([]);
    setCount(0);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh().catch(() => {
        setCount(0);
        setItems([]);
      });
    }, [refresh]),
  );

  return { count, items, refresh, dismiss, dismissAll };
}

export function AvailabilityAlerts({
  items,
  membershipActive,
  navigation,
  onDismiss,
  onDismissAll,
}: {
  items: AvailabilityNotice[];
  membershipActive: boolean;
  navigation: { navigate: (name: string, params?: Record<string, string>) => void };
  onDismiss?: (id: string) => void;
  onDismissAll?: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 12 }}>
      {onDismissAll ? (
        <Pressable style={ui.btnSecondary} onPress={onDismissAll}>
          <Text style={ui.btnSecondaryText}>Dismiss all</Text>
        </Pressable>
      ) : null}
      {items.map((item) => (
        <View key={item.id} style={[ui.card, { backgroundColor: "#fff1f6", borderColor: "#f9a8d4", borderWidth: 2 }]}>
          <Text style={ui.h2}>{item.title}</Text>
          <Text>{item.body}</Text>
          <Text style={ui.muted}>Contact details stay hidden until both sides can message in Bunny.</Text>
          <Pressable
            style={ui.btnSecondary}
            onPress={() => {
              if (item.href.startsWith("/custom-requests/")) {
                navigation.navigate("CustomRequestDetail", { id: item.href.split("/").pop() || "" });
              } else if (item.href.startsWith("/jobs/")) {
                navigation.navigate("JobDetail", { id: item.href.split("/").pop() || "" });
              } else if (item.href.startsWith("/dating/chat/")) {
                navigation.navigate("DatingChat", { userId: item.href.split("/").pop() || "" });
              } else if (item.href.startsWith("/dating")) {
                navigation.navigate("Dating");
              } else if (item.href.startsWith("/settings")) {
                navigation.navigate("Settings");
              } else {
                navigation.navigate("Profile");
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>View details</Text>
          </Pressable>
          {onDismiss ? (
            <Pressable style={ui.btnSecondary} onPress={() => onDismiss(item.id)}>
              <Text style={ui.btnSecondaryText}>Dismiss</Text>
            </Pressable>
          ) : null}
          {!membershipActive && item.type !== "dating_interest" && item.type !== "dating_match" ? (
            <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
              <Text style={ui.btnText}>{item.cta}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}
