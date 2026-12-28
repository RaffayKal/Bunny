import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = path.dirname(fileURLToPath(import.meta.url));
const assetlinks = readFileSync(path.join(dir, "../../public/.well-known/assetlinks.json"), "utf8");
const headers = readFileSync(path.join(dir, "../../public/_headers"), "utf8");

describe("Android Digital Asset Links", () => {
  it("publishes the Play package, upload cert, and a marked Play signing slot", () => {
    const parsed = JSON.parse(assetlinks) as Array<{
      target: { package_name: string; sha256_cert_fingerprints: string[] };
    }>;
    expect(parsed[0]?.target.package_name).toBe("www.playbunny.app");
    expect(parsed[0]?.target.sha256_cert_fingerprints).toContain(
      "1F:48:55:9B:B1:19:4F:9C:F7:5F:5D:B8:10:BF:51:A7:8C:CC:E5:9E:D9:C2:79:13:B6:69:25:3B:52:32:53:F1",
    );
    expect(parsed[0]?.target.sha256_cert_fingerprints).toContain("REPLACE_WITH_PLAY_APP_SIGNING_CERT_SHA256");
    expect(headers).toContain("/.well-known/assetlinks.json");
    expect(headers).toContain("Content-Type: application/json");
  });
});
