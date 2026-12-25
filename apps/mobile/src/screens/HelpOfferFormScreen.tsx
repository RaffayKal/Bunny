import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import type { HelpOfferDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function HelpOfferFormScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState(user?.city || "");
  const [rateAmount, setRateAmount] = useState("40");
  const [error, setError] = useState("");

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Post help offered</Text>
      <Text style={ui.muted}>List the help you can provide so people nearby can hire you.</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <TextInput style={ui.input} value={title} onChangeText={setTitle} placeholder="Title" />
      <TextInput style={ui.input} value={description} onChangeText={setDescription} placeholder="Description" />
      <TextInput style={ui.input} value={city} onChangeText={setCity} placeholder="City" />
      <TextInput style={ui.input} value={rateAmount} onChangeText={setRateAmount} placeholder="Rate" keyboardType="decimal-pad" />
      <Pressable
        style={ui.btn}
        onPress={() => {
          if (!user) {
            navigation.navigate("Login");
            return;
          }
          void api<{ offer: HelpOfferDto }>("/api/help-offers", {
            method: "POST",
            body: JSON.stringify({
              title,
              description,
              country: user.country || "US",
              city,
              postalCode: user.postalCode || "",
              rateType: "flat",
              rateAmount: Number(rateAmount),
              currency: user.currency || "USD",
            }),
          })
            .then(() => navigation.navigate("Custom"))
            .catch((err) => setError(err.message));
        }}
      >
        <Text style={ui.btnText}>Post help offered</Text>
      </Pressable>
    </ScrollView>
  );
}
