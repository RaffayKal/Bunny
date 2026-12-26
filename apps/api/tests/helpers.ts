import { ensurePlatformDefaults, SETTING_KEYS, writeSetting } from "../src/lib/settings.ts";

export const datingMatchPrefs = {
  gender: "woman" as const,
  interestedIn: ["man", "woman", "non_binary"] as Array<"man" | "woman" | "non_binary">,
};

export async function enableDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingEnabled, "true");
  await writeSetting(SETTING_KEYS.datingActive, "true");
}

export async function disableDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingEnabled, "false");
}

export async function pauseDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingActive, "false");
}

export async function resumeDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingActive, "true");
}
