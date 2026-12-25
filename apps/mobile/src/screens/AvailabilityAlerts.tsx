import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export type AvailabilityNotice = {
  id: string;
  type: "offer" | "booking_request" | "hire_interest" | "dating_interest";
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
  }, [user?.id, user?.membershipActive]);

  useFocusEffect(
    useCallback(() => {
      void refresh().catch(() => {
        setCount(0);
        setItems([]);
      });
    }, [refresh]),
  );

  return { count, items, refresh };
}

export function AvailabilityAlerts({
  items,
  membershipActive,
  navigation,
}: {
  items: AvailabilityNotice[];
  membershipActive: boolean;
  navigation: { navigate: (name: string, params?: Record<string, string>) => void };
}) {
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 12 }}>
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
              } else {
                navigation.navigate("Profile");
              }
            }}
          >
            <Text style={ui.btnSecondaryText}>View details</Text>
          </Pressable>
          {!membershipActive ? (
            <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
              <Text style={ui.btnText}>{item.cta}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}
