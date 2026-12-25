import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { DatingChatDto, DatingMessageDto } from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function DatingChatScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const userId = route.params?.userId as string;
  const [chat, setChat] = useState<DatingChatDto | null>(null);
  const [messages, setMessages] = useState<DatingMessageDto[]>([]);
  const [canMessage, setCanMessage] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const data = await api<{ chat: DatingChatDto; messages: DatingMessageDto[]; canMessage: boolean }>(
      `/api/dating/chats/${userId}/messages`,
    );
    setChat(data.chat);
    setMessages(data.messages);
    setCanMessage(data.canMessage);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>{chat ? `Private chat with ${chat.otherName}` : "Private Dating chat"}</Text>
      <Text style={ui.muted}>This room is only for your Dating match. Hiring stays separate.</Text>
      {chat?.introNote ? <Text>Intro note: {chat.introNote}</Text> : null}
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {messages.map((message) => (
        <View key={message.id} style={ui.card}>
          <Text style={ui.h2}>{message.sender.name}</Text>
          <Text>{message.body}</Text>
        </View>
      ))}
      {canMessage ? (
        <>
          <TextInput style={ui.input} value={body} onChangeText={setBody} placeholder="Write a message" />
          <Pressable
            style={ui.btn}
            onPress={() => {
              void api(`/api/dating/chats/${userId}/messages`, { method: "POST", body: JSON.stringify({ body }) })
                .then(() => {
                  setBody("");
                  return load();
                })
                .catch((err) => {
                  if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
                  else setError(err.message);
                });
            }}
          >
            <Text style={ui.btnText}>Send</Text>
          </Pressable>
        </>
      ) : (
        <Pressable style={ui.btn} onPress={() => navigation.navigate("Member")}>
          <Text style={ui.btnText}>Upgrade to message ($0.99 USD/month + applicable taxes)</Text>
        </Pressable>
      )}
      {!user ? <Text style={ui.muted}>Sign in to open this chat.</Text> : null}
    </ScrollView>
  );
}
