import { ensurePlatformDefaults, SETTING_KEYS, writeSetting } from "../src/lib/settings.ts";

export const datingMatchPrefs = {
  gender: "woman" as const,
  interestedIn: ["man", "woman", "non_binary"] as Array<"man" | "woman" | "non_binary">,
};

export async function enableDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingEnabled, "true");
}

export async function disableDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingEnabled, "false");
}
