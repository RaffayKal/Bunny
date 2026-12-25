import { prohibitedServicesError } from "@bunny/shared";
import { Text } from "react-native";
import { ui } from "./ui";

export function ProhibitedServicesWarning({ values }: { values: Array<string | null | undefined> }) {
  const error = prohibitedServicesError(...values);
  if (!error) return null;
  return <Text style={ui.error}>{error}</Text>;
}
