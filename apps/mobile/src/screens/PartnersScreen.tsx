import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { api } from "../lib/api";
import { ui } from "./ui";

export function PartnersScreen() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Partner with Bunny</Text>
      <Text>Bunny — Need someone? Advertising and local partnerships are open at https://playbunny.app.</Text>
      {saved ? <Text>{saved}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <TextInput style={ui.input} value={name} onChangeText={setName} placeholder="Name" />
      <TextInput style={ui.input} value={email} onChangeText={setEmail} placeholder="Email" />
      <TextInput style={ui.input} value={company} onChangeText={setCompany} placeholder="Company" />
      <TextInput style={ui.input} value={message} onChangeText={setMessage} placeholder="Message" />
      <Pressable
        style={ui.btn}
        onPress={() => {
          void api("/api/partners/inquiries", {
            method: "POST",
            body: JSON.stringify({ name, email, company, inquiryType: "advertising", message }),
          })
            .then(() => setSaved("Thanks. Bunny received your partnership inquiry."))
            .catch((err) => setError(err.message));
        }}
      >
        <Text style={ui.btnText}>Send inquiry</Text>
      </Pressable>
    </ScrollView>
  );
}
