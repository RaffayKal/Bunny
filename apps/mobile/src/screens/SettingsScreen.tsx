import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import type { SessionUser } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function SettingsScreen({ navigation }: { navigation: any }) {
  const { user, setUser } = useAuth();
  const [offerServices, setOfferServices] = useState(Boolean(user?.offerServices));
  const [notifyInApp, setNotifyInApp] = useState(user?.notifyInApp !== false);
  const [notifyEmail, setNotifyEmail] = useState(user?.notifyEmail !== false);
  const [availability, setAvailability] = useState(user?.availability || "");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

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

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Account Settings</Text>
      <Text style={ui.muted}>Turn on Offer Services here to accept jobs.</Text>
      {saved ? <Text style={ui.muted}>{saved}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Pressable style={ui.btnSecondary} onPress={() => setOfferServices(!offerServices)}>
        <Text style={ui.btnSecondaryText}>{offerServices ? "Offering services" : "Not offering services"}</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => setNotifyInApp(!notifyInApp)}>
        <Text style={ui.btnSecondaryText}>{notifyInApp ? "In-app notifications on" : "In-app notifications off"}</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => setNotifyEmail(!notifyEmail)}>
        <Text style={ui.btnSecondaryText}>{notifyEmail ? "Email notifications on" : "Email notifications off"}</Text>
      </Pressable>
      <TextInput style={ui.input} value={availability} onChangeText={setAvailability} placeholder="Availability" />
      <Pressable
        style={ui.btn}
        onPress={() => {
          void api<{ user: SessionUser }>("/api/users/me/settings", {
            method: "PATCH",
            body: JSON.stringify({ offerServices, notifyEmail, notifyInApp, availability }),
          })
            .then((data) => {
              setUser(data.user);
              setSaved("Settings saved.");
            })
            .catch((err) => setError(err.message));
        }}
      >
        <Text style={ui.btnText}>Save settings</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("HelpOfferForm")}>
        <Text style={ui.btnSecondaryText}>Post help offered</Text>
      </Pressable>
      <Pressable style={ui.btnSecondary} onPress={() => navigation.navigate("Partners")}>
        <Text style={ui.btnSecondaryText}>Advertise / Partners</Text>
      </Pressable>
    </ScrollView>
  );
}
