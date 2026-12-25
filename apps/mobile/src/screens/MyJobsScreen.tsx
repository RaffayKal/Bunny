import { useCallback, useState } from "react";
import { FlatList, Pressable, Text } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { JobSummary, OfferDto } from "@bunny/shared";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { OfferInterestBanner } from "./OfferInterestBanner";
import { ui } from "./ui";

export function MyJobsScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [openRequests, setOpenRequests] = useState<JobSummary[]>([]);
  const [offersByRequest, setOffersByRequest] = useState<Record<string, OfferDto[]>>({});

  useFocusEffect(
    useCallback(() => {
      api<{ jobs: JobSummary[] }>("/api/jobs/mine").then((data) => setJobs(data.jobs)).catch(() => setJobs([]));
      if (!user) return;
      api<{ requests: JobSummary[] }>("/api/custom-requests/mine")
        .then(async (data) => {
          const pending = data.requests.filter((request) => request.status === "open" && request.offerCount > 0);
          setOpenRequests(pending);
          const details = await Promise.all(
            pending.map((request) => api<{ request: JobSummary; offers: OfferDto[] }>(`/api/custom-requests/${request.id}`)),
          );
          setOffersByRequest(Object.fromEntries(details.map((detail) => [detail.request.id, detail.offers])));
        })
        .catch(() => {
          setOpenRequests([]);
          setOffersByRequest({});
        });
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
          {user && !user.membershipActive
            ? openRequests.map((request) => (
                <OfferInterestBanner
                  key={request.id}
                  request={request}
                  offers={offersByRequest[request.id] || []}
                  membershipActive={user.membershipActive}
                  onJoin={() => navigation.navigate("Member")}
                />
              ))
            : null}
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
