import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, Text, TextInput } from "react-native";
import * as ExpoLinking from "expo-linking";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { colors } from "../theme";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

const API = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";

type ProviderInfo = { id: string; name: string; enabled: boolean; startPath: string };

const FALLBACK_PROVIDERS: ProviderInfo[] = [
  { id: "google", name: "Google", enabled: false, startPath: "/api/auth/oauth/google/start" },
  { id: "x", name: "X", enabled: false, startPath: "/api/auth/oauth/x/start" },
  { id: "facebook", name: "Facebook", enabled: false, startPath: "/api/auth/oauth/facebook/start" },
  { id: "reddit", name: "Reddit", enabled: false, startPath: "/api/auth/oauth/reddit/start" },
  { id: "github", name: "GitHub", enabled: false, startPath: "/api/auth/oauth/github/start" },
];

function OAuthButtons({
  mode,
  agreedToTerms,
  onError,
}: {
  mode: "signin" | "signup";
  agreedToTerms: boolean;
  onError: (message: string) => void;
}) {
  const [providers, setProviders] = useState<ProviderInfo[]>(FALLBACK_PROVIDERS);

  useEffect(() => {
    void api<{ providers: ProviderInfo[] }>("/api/auth/providers")
      .then((data) => {
        if (Array.isArray(data.providers) && data.providers.length) setProviders(data.providers);
      })
      .catch(() => setProviders(FALLBACK_PROVIDERS));
  }, []);

  async function start(provider: ProviderInfo) {
    onError("");
    if (mode === "signup" && !agreedToTerms) {
      onError("Please agree to the Terms of Service and Privacy Policy");
      return;
    }
    if (!provider.enabled) {
      onError(`${provider.name} sign-in is not available yet. Please use email and password.`);
      return;
    }
    const redirect = ExpoLinking.createURL("oauth/callback");
    const params = new URLSearchParams({
      mode,
      agreedToTerms: "true",
      redirect,
      origin: redirect,
    });
    await Linking.openURL(`${API}${provider.startPath}?${params.toString()}`);
  }

  return (
    <>
      <Text style={ui.muted}>Or continue with</Text>
      {providers.map((provider) => (
        <Pressable
          key={provider.id}
          style={ui.btnSecondary}
          onPress={() => void start(provider)}
          accessibilityRole="button"
          accessibilityLabel={`Continue with ${provider.name}`}
        >
          <Text style={ui.btnSecondaryText}>
            Continue with {provider.name}
            {!provider.enabled ? " (unavailable)" : ""}
          </Text>
        </Pressable>
      ))}
    </>
  );
}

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
      <OAuthButtons mode="signin" agreedToTerms onError={setError} />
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
      <OAuthButtons mode="signup" agreedToTerms={agreedToTerms} onError={setError} />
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
