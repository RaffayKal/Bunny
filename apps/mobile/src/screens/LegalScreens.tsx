import { ScrollView, Text } from "react-native";
import { CUSTOM_JOB_POLICY_NOTE, PROHIBITED_SERVICES_NOTE } from "@bunny/shared";
import { useMembershipPrice } from "../lib/membershipPrice";
import { ui } from "./ui";

export function TermsScreen() {
  const { priceUsd, priceUsdWithTax } = useMembershipPrice();
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Terms of Service</Text>
      <Text>Bunny is a marketplace that connects independent helpers and hirers. Helpers are independent contractors, not Bunny employees.</Text>
      <Text style={ui.h2}>Membership</Text>
      <Text>Membership is {priceUsdWithTax} and renews automatically until you cancel from the Membership screen. The {priceUsd} base price does not include applicable taxes or any legally required fees.</Text>
      <Text style={ui.h2}>Protected Payment</Text>
      <Text>Booking payments are held until you approve. The helper checks in with the arrival PIN, uploads proof photos, and the hirer has 48 hours to sign off.</Text>
      <Text style={ui.h2}>Cancellations and no-shows</Text>
      <Text>If a helper declines, cancels, or is a no-show before PIN check-in, the held payment is refunded.</Text>
      <Text style={ui.h2}>Disputes</Text>
      <Text>A hirer can freeze the Protected Payment. Bunny reviews the booking and can release payment, issue a partial refund, or refund the hirer in full.</Text>
      <Text style={ui.h2}>Allowed services</Text>
      <Text>Massage & Wellness covers legitimate, non-sexual massage therapy, chair massage, recovery, and wellness, with local licensing where required. Chiropractor covers licensed chiropractic care and adjustments. Social & Event Companion covers strictly non-sexual social meetups, wedding or party plus-ones, and event companionship. Dating covers strictly non-sexual casual dating meetups, coffee or dinner dates, and social introductions.</Text>
      <Text>{CUSTOM_JOB_POLICY_NOTE}</Text>
      <Text style={ui.h2}>Acceptable use</Text>
      <Text>Do not use Bunny for illegal work, harassment, or fraud. {PROHIBITED_SERVICES_NOTE} This applies to every category, custom service, custom job, booking, profile, and message.</Text>
    </ScrollView>
  );
}

export function GuidelinesScreen() {
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Community Guidelines</Text>
      <Text>Bunny is a local-help marketplace for lawful, everyday jobs. These guidelines apply to category listings, custom services, custom job requests, bookings, profiles, and messages.</Text>
      <Text style={ui.h2}>What you can post</Text>
      <Text>{CUSTOM_JOB_POLICY_NOTE}</Text>
      <Text style={ui.h2}>What is not allowed</Text>
      <Text>{PROHIBITED_SERVICES_NOTE} Do not use a listed category or a custom job to disguise adult, erotic, or sexual services.</Text>
      <Text>Do not use Bunny for illegal work, harassment, fraud, or sharing contact details or outside payment links before a booking is protected in the app.</Text>
    </ScrollView>
  );
}

export function PrivacyScreen() {
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Privacy Policy</Text>
      <Text>Bunny collects account, booking, payment, message, and photo records needed to run the marketplace. Stripe processes card and bank payments. Bunny stores masked payment metadata only. Helpers may complete Stripe Identity and an optional Checkr background check.</Text>
      <Text>We use this information to verify email, process payments, send booking notifications, and resolve disputes. We do not sell personal information.</Text>
      <Text style={ui.h2}>Photo retention</Text>
      <Text>Completion proof and dispute photos are kept only for the minimum 180-day payment and dispute window, or longer while a dispute or legal hold is active. After that window ends and no legal hold remains, Bunny purges the photos.</Text>
      <Text>You can delete your account directly from Profile settings. Deletion cancels any active membership, removes listings, and wipes personal details.</Text>
    </ScrollView>
  );
}

export function SafetyScreen() {
  return (
    <ScrollView contentContainerStyle={ui.page}>
      <Text style={ui.title}>Payment Protection & Safety</Text>
      <Text>Protected Payment holds the job amount until the hirer approves. Helpers remain independent contractors.</Text>
      <Text>The helper checks in with the arrival PIN, uploads completion proof, and the hirer has 48 hours to sign off or report an issue. A no-show before check-in is refunded. Disputes freeze payment until the owner resolves them.</Text>
      <Text>{PROHIBITED_SERVICES_NOTE} Massage, chiropractic, dating, and social companion bookings must stay strictly non-sexual.</Text>
    </ScrollView>
  );
}
