import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import {
  DATING_INTENT_TAGS,
  DATING_MEMBERSHIP_NOTE,
  DATING_PHOTO_GUIDELINES,
  type DatingProfileDto,
} from "@bunny/shared";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ui } from "./ui";

export function DatingScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<"discover" | "likes" | "matches">("discover");
  const [profiles, setProfiles] = useState<DatingProfileDto[]>([]);
  const [likes, setLikes] = useState<DatingProfileDto[]>([]);
  const [matches, setMatches] = useState<DatingProfileDto[]>([]);
  const [city, setCity] = useState("");
  const [county, setCounty] = useState("");
  const [error, setError] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (city) params.set("city", city);
    if (county) params.set("county", county);
    const data = await api<{ profiles: DatingProfileDto[] }>(`/api/dating?${params.toString()}`);
    setProfiles(data.profiles);
    setPhotoIndex(0);
    if (user) {
      const [likesData, matchData] = await Promise.all([
        api<{ profiles: DatingProfileDto[] }>("/api/dating/likes"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/matches"),
      ]);
      setLikes(likesData.profiles);
      setMatches(matchData.profiles);
    }
  }, [city, county, user]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  const current = profiles[0];

  async function act(userId: string, action: "interested" | "pass") {
    if (!user) {
      navigation.navigate("Login");
      return;
    }
    await api(`/api/dating/${userId}/${action}`, { method: "POST", body: JSON.stringify({}) });
    await load();
  }

  async function report(userId: string) {
    if (!user) {
      navigation.navigate("Login");
      return;
    }
    await api(`/api/dating/${userId}/report`, {
      method: "POST",
      body: JSON.stringify({ reason: "safety", details: "Reported and blocked from Dating.", block: true }),
    });
    await load();
  }

  const list = tab === "likes" ? likes : tab === "matches" ? matches : profiles;

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Bunny Dating</Text>
      <Text style={ui.muted}>{DATING_MEMBERSHIP_NOTE}</Text>
      <Text style={ui.muted}>{DATING_PHOTO_GUIDELINES}</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <View style={ui.row}>
        {(["discover", "likes", "matches"] as const).map((item) => (
          <Pressable key={item} style={tab === item ? ui.btn : ui.btnSecondary} onPress={() => (user || item === "discover" ? setTab(item) : navigation.navigate("Login"))}>
            <Text style={tab === item ? ui.btnText : ui.btnSecondaryText}>{item === "discover" ? "Discover" : item === "likes" ? "Likes You" : "Matches"}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput style={ui.input} placeholder="City" value={city} onChangeText={setCity} />
      <TextInput style={ui.input} placeholder="County" value={county} onChangeText={setCounty} />
      <Pressable style={ui.btnSecondary} onPress={() => void load()}>
        <Text style={ui.btnSecondaryText}>Switch location</Text>
      </Pressable>
      {tab === "discover" && current ? (
        <View style={ui.card}>
          {current.photos[photoIndex] ? (
            <Pressable onPress={() => setPhotoIndex((value) => (value + 1) % Math.max(current.photos.length, 1))}>
              <Image source={{ uri: current.photos[photoIndex].url }} style={{ width: "100%", height: 360, borderRadius: 16 }} />
            </Pressable>
          ) : null}
          <Text style={ui.h2}>{current.name}{current.age ? `, ${current.age}` : ""}</Text>
          <Text style={ui.muted}>{current.activityLabel} · {[current.city, current.county].filter(Boolean).join(", ")}</Text>
          {current.intentTags[0] ? <Text style={ui.badge}>{current.intentTags[0]}</Text> : null}
          <Text>{current.bio}</Text>
          <View style={ui.row}>
            <Pressable style={ui.btnSecondary} onPress={() => void api("/api/dating/rewind", { method: "POST" }).then(() => load()).catch((err) => setError(err.message))}>
              <Text style={ui.btnSecondaryText}>Rewind</Text>
            </Pressable>
            <Pressable style={ui.btnSecondary} onPress={() => void act(current.userId, "pass")}>
              <Text style={ui.btnSecondaryText}>Pass</Text>
            </Pressable>
            <Pressable style={ui.btn} onPress={() => void act(current.userId, "interested")}>
              <Text style={ui.btnText}>Like</Text>
            </Pressable>
            <Pressable style={ui.btnSecondary} onPress={() => void report(current.userId)}>
              <Text style={ui.btnSecondaryText}>Report & Block</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {tab !== "discover" && list.map((profile) => (
        <View key={profile.id} style={ui.card}>
          <Text style={ui.h2}>{profile.name}{profile.age ? `, ${profile.age}` : ""}</Text>
          <Text style={ui.muted}>{profile.activityLabel}</Text>
          {profile.introNote ? <Text>Intro note: {profile.introNote}</Text> : null}
          {tab === "matches" ? (
            <Pressable
              style={ui.btn}
              onPress={() => {
                void api(`/api/dating/${profile.userId}/connect`, { method: "POST" })
                  .then(() => navigation.navigate("Helper", { id: profile.userId }))
                  .catch((err) => {
                    if (err instanceof ApiError && err.code === "MEMBERSHIP_REQUIRED") navigation.navigate("Member");
                    else setError(err.message);
                  });
              }}
            >
              <Text style={ui.btnText}>Connect</Text>
            </Pressable>
          ) : (
            <Pressable style={ui.btn} onPress={() => void act(profile.userId, "interested")}>
              <Text style={ui.btnText}>Like back</Text>
            </Pressable>
          )}
        </View>
      ))}
      <Text style={ui.muted}>Intent tags: {DATING_INTENT_TAGS.join(" · ")}</Text>
    </ScrollView>
  );
}
