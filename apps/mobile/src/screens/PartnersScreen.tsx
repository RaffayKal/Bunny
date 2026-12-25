import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function PartnersScreen() {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    try {
      await api("/api/partners/inquiries", {
        method: "POST",
        body: JSON.stringify({ name, email, company, kind: "advertising", message }),
      });
      setSaved("Thanks. Bunny will follow up about advertising or a partnership.");
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that inquiry");
    }
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Partners & advertising</Text>
      <Text style={ui.muted}>Bunny — Need someone?</Text>
      <Text>Bunny at https://playbunny.app is open for advertising and brand or local partnerships.</Text>
      {saved ? <Text style={ui.muted}>{saved}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <TextInput style={ui.input} value={name} onChangeText={setName} placeholder="Name" />
      <TextInput style={ui.input} value={email} onChangeText={setEmail} placeholder="Email" />
      <TextInput style={ui.input} value={company} onChangeText={setCompany} placeholder="Company" />
      <TextInput style={ui.input} value={message} onChangeText={setMessage} placeholder="Message" />
      <Pressable style={ui.btn} onPress={() => void submit()}>
        <Text style={ui.btnText}>Send inquiry</Text>
      </Pressable>
    </ScrollView>
  );
}
