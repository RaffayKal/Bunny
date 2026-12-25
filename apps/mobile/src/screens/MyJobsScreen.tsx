import { useCallback, useState } from "react";
import { FlatList, Pressable, Text } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { JobSummary } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AvailabilityAlerts, useAvailabilityAlerts } from "./AvailabilityAlerts";
import { ui } from "./ui";

export function MyJobsScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const { items: alerts, dismiss, dismissAll } = useAvailabilityAlerts();
  const [jobs, setJobs] = useState<JobSummary[]>([]);

  useFocusEffect(
    useCallback(() => {
      api<{ jobs: JobSummary[] }>("/api/jobs/mine").then((data) => setJobs(data.jobs)).catch(() => setJobs([]));
    }, [user?.id]),
  );

  return (
    <FlatList
      data={jobs}
      keyExtractor={(item) => item.id}
      contentContainerStyle={ui.page}
      ListHeaderComponent={
        <>
          <Text style={ui.title}>My bookings</Text>
          {user ? (
            <AvailabilityAlerts
              items={alerts.filter((item) => item.type !== "dating_interest" && item.type !== "dating_match")}
              membershipActive={user.membershipActive}
              navigation={navigation}
              onDismiss={(id) => void dismiss(id)}
              onDismissAll={() => void dismissAll()}
            />
          ) : null}
        </>
      }
      renderItem={({ item }) => (
        <Pressable style={ui.card} onPress={() => navigation.navigate("JobDetail", { id: item.id })}>
          <Text style={ui.h2}>{item.title}</Text>
          <Text style={ui.muted}>{item.status.replaceAll("_", " ")}</Text>
          {item.status === "completed" && item.hiredHelper ? (
            <Pressable onPress={() => navigation.navigate("Helper", { id: item.hiredHelper?.id, category: item.category })}>
              <Text style={ui.btnText}>Book Again</Text>
            </Pressable>
          ) : null}
        </Pressable>
      )}
    />
  );
}
