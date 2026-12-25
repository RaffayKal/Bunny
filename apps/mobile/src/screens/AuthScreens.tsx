import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ExpoLinking from "expo-linking";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { colors } from "../theme";
import { CountryPicker } from "./CountryPicker";
import { ui } from "./ui";

const API = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";

type ProviderInfo = { id: string; name: string; enabled: boolean; startPath: string };

const FEATURED_PROVIDERS: ProviderInfo[] = [
  { id: "facebook", name: "Facebook", enabled: false, startPath: "/api/auth/oauth/facebook/start" },
  { id: "x", name: "X", enabled: false, startPath: "/api/auth/oauth/x/start" },
];

function listedProviders(list: unknown): ProviderInfo[] {
  if (!Array.isArray(list)) return FEATURED_PROVIDERS;
  const parsed = list.filter((item): item is ProviderInfo => {
    if (!item || typeof item !== "object") return false;
    const provider = item as Partial<ProviderInfo>;
    return (
      typeof provider.id === "string" &&
      typeof provider.name === "string" &&
      typeof provider.startPath === "string"
    );
  });
  const byId = new Map(parsed.map((item) => [item.id, item]));
  const featured = FEATURED_PROVIDERS.map((item) => byId.get(item.id) || item);
  const rest = parsed.filter((item) => item.enabled && item.id !== "facebook" && item.id !== "x");
  return [...featured, ...rest];
}

function OAuthButtons({
  mode,
  agreedToTerms,
  onError,
}: {
  mode: "signin" | "signup";
  agreedToTerms: boolean;
  onError: (message: string) => void;
}) {
  const [providers, setProviders] = useState<ProviderInfo[]>(FEATURED_PROVIDERS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api<{ providers: ProviderInfo[] }>("/api/auth/providers")
      .then((data) => {
        if (!cancelled) setProviders(listedProviders(data.providers));
      })
      .catch(() => {
        if (!cancelled) setProviders(FEATURED_PROVIDERS);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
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

  if (!loaded) return null;

  return (
    <View style={oauthStyles.block}>
      <Text style={ui.muted}>Or continue with</Text>
      <View style={oauthStyles.stack}>
        {providers.map((provider) => (
          <Pressable
            key={provider.id}
            style={[ui.btnSecondary, oauthStyles.full]}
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
      </View>
    </View>
  );
}

const oauthStyles = StyleSheet.create({
  block: { gap: 12 },
  stack: { gap: 12 },
  full: { width: "100%" },
});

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
