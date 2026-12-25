import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { api } from "../lib/api";
import { ui } from "./ui";

export function ForgotPasswordScreen({ navigation }: { navigation: any }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Forgot password</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {message ? <Text>{message}</Text> : null}
      <TextInput style={ui.input} autoCapitalize="none" placeholder="Email" value={email} onChangeText={setEmail} />
      <Pressable
        style={ui.btn}
        onPress={async () => {
          try {
            const data = await api<{ message: string }>("/api/auth/forgot-password", {
              method: "POST",
              body: JSON.stringify({ email }),
            });
            setMessage(data.message);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not start password reset");
          }
        }}
      >
        <Text style={ui.btnText}>Send reset link</Text>
      </Pressable>
      <Pressable onPress={() => navigation.navigate("ResetPassword")}>
        <Text style={ui.muted}>Have a reset token? Enter it here</Text>
      </Pressable>
    </ScrollView>
  );
}

export function ResetPasswordScreen() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Reset password</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {message ? <Text>{message}</Text> : null}
      <TextInput style={ui.input} placeholder="Reset token" value={token} onChangeText={setToken} />
      <TextInput style={ui.input} placeholder="New password" secureTextEntry value={password} onChangeText={setPassword} />
      <Pressable
        style={ui.btn}
        onPress={async () => {
          try {
            await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
            setMessage("Password updated. You can sign in with the new password.");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not reset password");
          }
        }}
      >
        <Text style={ui.btnText}>Update password</Text>
      </Pressable>
    </ScrollView>
  );
}

export function VerifyEmailScreen() {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Verify email</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {message ? <Text>{message}</Text> : null}
      <TextInput style={ui.input} placeholder="Verification token" value={token} onChangeText={setToken} />
      <Pressable
        style={ui.btn}
        onPress={async () => {
          try {
            await api("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) });
            setMessage("Email verified.");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not verify email");
          }
        }}
      >
        <Text style={ui.btnText}>Verify email</Text>
      </Pressable>
    </ScrollView>
  );
}
