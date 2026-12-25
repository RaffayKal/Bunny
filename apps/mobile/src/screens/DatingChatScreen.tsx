import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { DATING_CHAT_MEMBERSHIP_NOTE, type DatingChatDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function DatingChatScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const userId = route.params?.userId as string;
  const [chat, setChat] = useState<DatingChatDto | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [upgrade, setUpgrade] = useState(false);

  const load = useCallback(async () => {
    const data = await api<{ chat: DatingChatDto }>(`/api/dating/chats/${userId}`);
    setChat(data.chat);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  async function send() {
    try {
      await api(`/api/dating/chats/${userId}/messages`, { method: "POST", body: JSON.stringify({ body }) });
      setBody("");
      setUpgrade(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") {
        setUpgrade(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Could not send that message");
      }
    }
  }

  if (!chat) {
    return (
      <ScrollView contentContainerStyle={ui.page}>
        <Text>{error || "Loading private chat…"}</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Private chat with {chat.otherUser.name}</Text>
      <Text style={ui.muted}>This match stays in Dating. It is not a job booking.</Text>
      {chat.messages.map((message) => (
        <View key={message.id} style={ui.card}>
          <Text style={ui.h2}>{message.sender.name}</Text>
          <Text>{message.body}</Text>
        </View>
      ))}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {upgrade || !chat.canSend ? (
        <View style={ui.card}>
          <Text>{DATING_CHAT_MEMBERSHIP_NOTE}</Text>
          <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
            <Text style={ui.btnText}>Activate membership</Text>
          </Pressable>
        </View>
      ) : null}
      <TextInput style={ui.input} value={body} onChangeText={setBody} placeholder="Write a respectful hello" />
      <Pressable style={ui.btn} onPress={() => void send()}>
        <Text style={ui.btnText}>Send message</Text>
      </Pressable>
      {!user ? <Text style={ui.muted}>Sign in to open this chat.</Text> : null}
    </ScrollView>
  );
}
