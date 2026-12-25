import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { categoryBySlug } from "@bunny/shared";
import { api } from "../lib/api";
import { ui } from "./ui";
import { navigationRef } from "../lib/navigation";

type AssistantDraft = {
  title: string;
  description: string;
  categorySlug: string;
  suggestedPriceUsd: number;
  tips: string[];
};

type AssistantReply = {
  mode: "chat" | "draft";
  providerLabel: string;
  reply: string;
  draft?: AssistantDraft;
};

const CHIPS = [
  { label: "Draft a job post", prompt: "Draft a job post for help around the house", mode: "draft" as const, draftKind: "job" as const },
  { label: "Write my service listing", prompt: "Write a service listing for the help I can offer", mode: "draft" as const, draftKind: "service" as const },
  { label: "Estimate a fair price", prompt: "Estimate a fair price for a local moving or cleaning job", mode: "chat" as const },
  { label: "How Bunny works", prompt: "How Bunny works", mode: "chat" as const },
];

export function BunnyAssistant() {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AssistantReply | null>(null);
  const [draftKind, setDraftKind] = useState<"job" | "service">("job");
  const [copied, setCopied] = useState(false);
  const remaining = useMemo(() => 1000 - prompt.length, [prompt.length]);

  async function ask(nextPrompt: string, mode: "chat" | "draft" = "chat", nextKind?: "job" | "service") {
    const trimmed = nextPrompt.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<AssistantReply>("/api/ai/assist", {
        method: "POST",
        body: JSON.stringify({ mode, prompt: trimmed.slice(0, 1000), draftKind: nextKind }),
      });
      if (nextKind) setDraftKind(nextKind);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The assistant could not answer right now.");
    } finally {
      setBusy(false);
    }
  }

  async function copyDraft() {
    if (!result?.draft) return;
    await Clipboard.setStringAsync(`${result.draft.title}\n\n${result.draft.description}\n\nSuggested price: $${result.draft.suggestedPriceUsd}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function useDraft() {
    if (!result?.draft) return;
    const category = categoryBySlug(result.draft.categorySlug);
    if (draftKind === "service") {
      await AsyncStorage.setItem(
        "bunny_custom_service_draft",
        JSON.stringify({
          title: result.draft.title,
          description: result.draft.description,
          rateAmount: result.draft.suggestedPriceUsd,
          categoryGroup: category?.group || "Custom / Anything Else",
        }),
      );
      setOpen(false);
      if (navigationRef.isReady()) navigationRef.navigate("Home", { screen: "Profile" });
      return;
    }
    setOpen(false);
    if (navigationRef.isReady()) navigationRef.navigate("PostCustomRequest", {
      draftTitle: result.draft.title,
      draftDescription: result.draft.description,
      draftPrice: result.draft.suggestedPriceUsd,
      draftCategoryGroup: category?.group || "Custom / Anything Else",
    });
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={{
          position: "absolute",
          right: 16,
          bottom: 78,
          backgroundColor: "#E11D74",
          borderRadius: 999,
          paddingHorizontal: 16,
          paddingVertical: 12,
          minHeight: 44,
        }}
      >
        <Text style={{ color: "white", fontWeight: "700" }}>Bunny Assistant</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <ScrollView contentContainerStyle={[ui.page, { paddingTop: 48 }]}>
          <View style={ui.row}>
            <Text style={ui.title}>Bunny Assistant</Text>
            <Pressable style={ui.btnSecondary} onPress={() => setOpen(false)}>
              <Text style={ui.btnSecondaryText}>Close</Text>
            </Pressable>
          </View>
          <Text style={ui.muted}>Ask a question or draft a post. Contact details stay off Bunny.</Text>
          <View style={ui.row}>
            {CHIPS.map((chip) => (
              <Pressable
                key={chip.label}
                style={ui.btnSecondary}
                onPress={() => {
                  setPrompt(chip.prompt);
                  void ask(chip.prompt, chip.mode, chip.draftKind);
                }}
              >
                <Text style={ui.btnSecondaryText}>{chip.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[ui.input, { minHeight: 110, textAlignVertical: "top" }]}
            multiline
            maxLength={1000}
            value={prompt}
            onChangeText={setPrompt}
            placeholder="Describe the job, listing, or question"
          />
          <Text style={ui.muted}>{remaining} characters left</Text>
          <Pressable
            style={ui.btn}
            onPress={() => {
              const nextKind = /service listing|i can help/i.test(prompt) ? "service" : "job";
              void ask(prompt, /draft|listing|write my/i.test(prompt) ? "draft" : "chat", nextKind);
            }}
          >
            <Text style={ui.btnText}>{busy ? "Thinking…" : "Ask"}</Text>
          </Pressable>
          {error ? <Text style={ui.error}>{error}</Text> : null}
          {result ? (
            <View style={ui.card}>
              <Text style={ui.badge}>{result.providerLabel}</Text>
              <Text>{result.reply}</Text>
              {result.draft ? (
                <View style={{ gap: 8 }}>
                  <Text style={ui.h2}>{result.draft.title}</Text>
                  <Text>{result.draft.description}</Text>
                  <Text style={ui.muted}>
                    {categoryBySlug(result.draft.categorySlug)?.name || result.draft.categorySlug} · ${result.draft.suggestedPriceUsd} USD
                  </Text>
                  {result.draft.tips.map((tip) => (
                    <Text key={tip} style={ui.muted}>{tip}</Text>
                  ))}
                  <Pressable style={ui.btnSecondary} onPress={() => void copyDraft()}>
                    <Text style={ui.btnSecondaryText}>{copied ? "Copied" : "Copy"}</Text>
                  </Pressable>
                  <Pressable style={ui.btn} onPress={() => void useDraft()}>
                    <Text style={ui.btnText}>Use in form</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </Modal>
    </>
  );
}
