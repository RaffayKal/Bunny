import { ensurePlatformDefaults, SETTING_KEYS, writeSetting } from "../src/lib/settings.ts";

export async function enableDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingEnabled, "true");
}

export async function disableDatingForTests() {
  await ensurePlatformDefaults();
  await writeSetting(SETTING_KEYS.datingEnabled, "false");
}
