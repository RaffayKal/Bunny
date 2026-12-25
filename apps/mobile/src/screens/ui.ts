import { StyleSheet } from "react-native";
import { colors } from "../theme";

export const ui = StyleSheet.create({
  page: { padding: 16, backgroundColor: colors.paper, gap: 12, flexGrow: 1 },
  title: { fontSize: 28, fontWeight: "700", color: colors.ink },
  h2: { fontSize: 20, fontWeight: "700", color: colors.ink },
  muted: { color: colors.muted },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.line, gap: 8 },
  input: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, fontSize: 16 },
  btn: { backgroundColor: colors.forest, borderRadius: 12, padding: 12, alignItems: "center" },
  btnSecondary: { backgroundColor: colors.white, borderRadius: 12, padding: 12, alignItems: "center", borderWidth: 1, borderColor: colors.line },
  btnCash: { backgroundColor: "#111", borderRadius: 12, padding: 12, alignItems: "center" },
  btnText: { color: colors.white, fontWeight: "700" },
  btnSecondaryText: { color: colors.forestDark, fontWeight: "700" },
  cashText: { color: "#00d632", fontWeight: "700" },
  error: { color: colors.danger },
  badge: { color: colors.forestDark, fontWeight: "700", backgroundColor: colors.badge, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
});
