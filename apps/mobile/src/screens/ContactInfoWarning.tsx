import { contactInfoError } from "@bunny/shared";
import { Text } from "react-native";
import { ui } from "./ui";

export function ContactInfoWarning({ values }: { values: Array<string | null | undefined> }) {
  const error = contactInfoError(...values);
  if (!error) return null;
  return <Text style={ui.error}>{error}</Text>;
}
