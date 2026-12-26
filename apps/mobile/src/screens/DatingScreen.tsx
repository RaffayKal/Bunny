import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import {
  DATING_GENDERS,
  DATING_GENDER_LABELS,
  DATING_INTENT_TAGS,
  DATING_INTERESTED_IN_LABELS,
  DATING_MEMBERSHIP_NOTE,
  datingGenderSetupComplete,
  suggestDatingInterestedIn,
  type DatingGender,
  type DatingProfileDto,
} from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDatingActive } from "../lib/platformControls";
import { ui } from "./ui";

export function DatingScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const datingActive = useDatingActive();
  const [tab, setTab] = useState<"discover" | "likes" | "matches">("discover");
  const [profiles, setProfiles] = useState<DatingProfileDto[]>([]);
  const [likes, setLikes] = useState<DatingProfileDto[]>([]);
  const [matches, setMatches] = useState<DatingProfileDto[]>([]);
  const [mine, setMine] = useState<DatingProfileDto | null>(null);
  const [needsGenderSetup, setNeedsGenderSetup] = useState(false);
  const [city, setCity] = useState("");
  const [county, setCounty] = useState("");
  const [error, setError] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);
  const [gender, setGender] = useState<DatingGender | "">("");
  const [interestedIn, setInterestedIn] = useState<DatingGender[]>([]);
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (city) params.set("city", city);
    if (county) params.set("county", county);
    const data = await api<{ profiles: DatingProfileDto[]; needsGenderSetup?: boolean }>(`/api/dating?${params.toString()}`);
    setProfiles(data.profiles);
    setNeedsGenderSetup(Boolean(data.needsGenderSetup));
    setPhotoIndex(0);
    if (user) {
      const [mineData, likesData, matchData] = await Promise.all([
        api<{ profile: DatingProfileDto | null; needsGenderSetup?: boolean }>("/api/dating/me"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/likes"),
        api<{ profiles: DatingProfileDto[] }>("/api/dating/matches"),
      ]);
      setMine(mineData.profile);
      setLikes(likesData.profiles);
      setMatches(matchData.profiles);
      const setupNeeded = Boolean(mineData.needsGenderSetup || mineData.profile?.needsGenderSetup || data.needsGenderSetup);
      setNeedsGenderSetup(setupNeeded);
      if (mineData.profile) {
        setGender(mineData.profile.gender || "");
        setInterestedIn(
          mineData.profile.interestedIn.length
            ? mineData.profile.interestedIn
            : suggestDatingInterestedIn(mineData.profile.lookingFor),
        );
        setBio(mineData.profile.bio || "");
      }
    }
  }, [city, county, user]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) => setError(err.message));
    }, [load]),
  );

  const current = profiles[0];

  function toggleInterestedIn(value: DatingGender) {
    setInterestedIn((currentPrefs) =>
      currentPrefs.includes(value) ? currentPrefs.filter((item) => item !== value) : [...currentPrefs, value],
    );
  }

  async function saveGenderSetup() {
    if (!user) {
      navigation.navigate("Login");
      return;
    }
    if (!datingGenderSetupComplete(gender, interestedIn)) {
      setError("Choose “I am a” and at least one “Interested in” option.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api("/api/dating/me", {
        method: "PUT",
        body: JSON.stringify({
          bio: bio.trim() || mine?.bio || "Looking for coffee and easy conversation nearby.",
          gender,
          interestedIn,
          lookingFor: mine?.lookingFor || "",
          country: mine?.country || user.country || "US",
          city: mine?.city || user.city || city || "",
          county: mine?.county || county || "",
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Dating preferences");
    } finally {
      setSaving(false);
    }
  }

  async function act(userId: string, action: "interested" | "pass") {
    if (!user) {
      navigation.navigate("Login");
      return;
    }
    if (!datingActive) {
      setError("Dating activity is paused right now. New profiles, likes, and matches are temporarily unavailable.");
      return;
    }
    const data = await api<{ matched: boolean }>(`/api/dating/${userId}/${action}`, { method: "POST", body: JSON.stringify({}) });
    await load();
    if (data.matched) navigation.navigate("DatingChat", { userId });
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
  const showSetup = Boolean(user && (needsGenderSetup || !mine));

  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Meet local people near you</Text>
      <Text style={ui.muted}>{DATING_MEMBERSHIP_NOTE}</Text>
      <Text style={ui.muted}>Upload up to 6 photos.</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {!datingActive ? <Text style={ui.muted}>Dating activity is paused right now. You can still browse, but new profiles, likes, and matches are temporarily unavailable.</Text> : null}
      {showSetup ? (
        <View style={ui.card}>
          <Text style={ui.h2}>{mine ? "Confirm your gender and preferences" : "Set up Dating"}</Text>
          <Text style={ui.muted}>
            Dating matches both ways. Choose who you are and who you want to meet.
            {mine?.lookingFor ? ` Your previous Looking for note was “${mine.lookingFor}”. Please confirm below.` : ""}
          </Text>
          <Text style={{ fontWeight: "700" }}>I am a</Text>
          <View style={ui.row}>
            {DATING_GENDERS.map((item) => (
              <Pressable key={item} style={gender === item ? ui.btn : ui.btnSecondary} onPress={() => setGender(item)}>
                <Text style={gender === item ? ui.btnText : ui.btnSecondaryText}>{DATING_GENDER_LABELS[item]}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontWeight: "700" }}>Interested in</Text>
          <View style={ui.row}>
            {DATING_GENDERS.map((item) => (
              <Pressable key={item} style={interestedIn.includes(item) ? ui.btn : ui.btnSecondary} onPress={() => toggleInterestedIn(item)}>
                <Text style={interestedIn.includes(item) ? ui.btnText : ui.btnSecondaryText}>{DATING_INTERESTED_IN_LABELS[item]}</Text>
              </Pressable>
            ))}
            <Pressable
              style={interestedIn.length === DATING_GENDERS.length ? ui.btn : ui.btnSecondary}
              onPress={() => setInterestedIn([...DATING_GENDERS])}
            >
              <Text style={interestedIn.length === DATING_GENDERS.length ? ui.btnText : ui.btnSecondaryText}>Everyone</Text>
            </Pressable>
          </View>
          {!mine ? (
            <TextInput
              style={ui.input}
              placeholder="Short bio"
              value={bio}
              onChangeText={setBio}
            />
          ) : null}
          <Pressable style={ui.btn} onPress={() => void saveGenderSetup()} disabled={saving}>
            <Text style={ui.btnText}>{saving ? "Saving…" : "Save and start matching"}</Text>
          </Pressable>
        </View>
      ) : null}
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
      {tab === "discover" && !showSetup && current ? (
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
      {tab === "discover" && !showSetup && !current ? (
        <Text style={ui.muted}>No compatible profiles nearby yet.</Text>
      ) : null}
      {tab !== "discover" && list.map((profile) => (
        <View key={profile.id} style={ui.card}>
          <Text style={ui.h2}>{profile.name}{profile.age ? `, ${profile.age}` : ""}</Text>
          <Text style={ui.muted}>{profile.activityLabel}</Text>
          {profile.introNote ? <Text>Intro note: {profile.introNote}</Text> : null}
          {tab === "matches" ? (
            <Pressable
              style={ui.btn}
              onPress={() => navigation.navigate("DatingChat", { userId: profile.userId })}
            >
              <Text style={ui.btnText}>Open Private Chat</Text>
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
