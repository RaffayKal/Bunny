import { Pressable, Text, View } from "react-native";
import { formatMoney, localeForCountry, type JobSummary, type OfferDto } from "@bunny/shared";
import { useMembershipPrice } from "../lib/membershipPrice";
import { ui } from "./ui";

export function OfferInterestBanner({
  request,
  offers,
  membershipActive,
  onJoin,
}: {
  request: JobSummary;
  offers: OfferDto[];
  membershipActive: boolean;
  onJoin: () => void;
}) {
  const { priceMoWithTax } = useMembershipPrice();
  const pending = offers.filter((offer) => offer.status === "pending");
  if (membershipActive || request.status !== "open" || pending.length === 0) return null;

  return (
    <View style={[ui.card, { backgroundColor: "#fff1f6", borderColor: "#f9a8d4", borderWidth: 2 }]}>
      <Text style={ui.h2}>A helper wants to take your job</Text>
      <Text style={ui.badge}>{pending.length} {pending.length === 1 ? "offer" : "offers"}</Text>
      {pending.map((offer) => (
        <View key={offer.id} style={{ gap: 4 }}>
          <Text style={ui.h2}>{offer.helper.name}</Text>
          <Text>{formatMoney(offer.proposedAmount || request.budgetAmount, request.currency, localeForCountry(request.country))}</Text>
          {offer.helper.verifiedBadge ? <Text style={ui.badge}>ID Verified (Stripe Identity)</Text> : null}
          {offer.helper.backgroundCheckedBadge && offer.helper.offerServices ? (
            <Text style={ui.badge}>Background Checked (Checkr, worker-only)</Text>
          ) : null}
          <Text>{offer.message}</Text>
        </View>
      ))}
      <Pressable style={ui.btn} onPress={onJoin}>
        <Text style={ui.btnText}>Activate membership ({priceMoWithTax}) to message and hire this helper</Text>
      </Pressable>
    </View>
  );
}
