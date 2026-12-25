import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { useAuth } from "../lib/auth";
import { colors } from "../theme";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

export function LoginScreen({ navigation }: { navigation: any }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Sign in</Text>
      <Text style={ui.muted}>Demo password is password123.</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <TextInput style={ui.input} autoCapitalize="none" value={email} onChangeText={setEmail} placeholder="Email" />
      <TextInput style={ui.input} secureTextEntry value={password} onChangeText={setPassword} placeholder="Password" />
      <Pressable
        style={ui.btn}
        onPress={async () => {
          try {
            await login(email, password);
            navigation.goBack();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not sign in");
          }
        }}
      >
        <Text style={ui.btnText}>Sign in</Text>
      </Pressable>
      <Pressable onPress={() => navigation.navigate("ForgotPassword")}>
        <Text style={{ color: colors.forest, marginTop: 12 }}>Forgot password?</Text>
      </Pressable>
      <Pressable onPress={() => navigation.navigate("Signup")}>
        <Text style={{ color: colors.forest, marginTop: 12 }}>Create an account</Text>
      </Pressable>
    </ScrollView>
  );
}

export function SignupScreen({ navigation }: { navigation: any }) {
  const { signup } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", password: "", country: "US", city: "Austin", postalCode: "" });
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState("");

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Join Bunny</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <TextInput style={ui.input} placeholder="Name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
      <TextInput style={ui.input} placeholder="Email" autoCapitalize="none" value={form.email} onChangeText={(email) => setForm({ ...form, email })} />
      <TextInput style={ui.input} placeholder="Password" secureTextEntry value={form.password} onChangeText={(password) => setForm({ ...form, password })} />
      <CountryPicker value={form.country} onChange={(country) => setForm({ ...form, country })} />
      <TextInput style={ui.input} placeholder="City" value={form.city} onChangeText={(city) => setForm({ ...form, city })} />
      <TextInput style={ui.input} placeholder="Postal code" value={form.postalCode} onChangeText={(postalCode) => setForm({ ...form, postalCode })} />
      <Pressable style={ui.btnSecondary} onPress={() => setAgreedToTerms(!agreedToTerms)}>
        <Text style={ui.btnSecondaryText}>{agreedToTerms ? "✓ " : ""}I agree to the Terms of Service and Privacy Policy</Text>
      </Pressable>
      <Pressable onPress={() => navigation.navigate("Terms")}><Text style={ui.muted}>Read Terms of Service</Text></Pressable>
      <Pressable onPress={() => navigation.navigate("Privacy")}><Text style={ui.muted}>Read Privacy Policy</Text></Pressable>
      <Pressable
        style={ui.btn}
        onPress={async () => {
          if (!agreedToTerms) {
            setError("Please agree to the Terms of Service and Privacy Policy");
            return;
          }
          try {
            await signup({ ...form, agreedToTerms: true });
            navigation.goBack();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not join");
          }
        }}
      >
        <Text style={ui.btnText}>Create account</Text>
      </Pressable>
    </ScrollView>
  );
}
