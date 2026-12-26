/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { isCurrentLoad, notifyLiveData, notifyPlatformControls } from "./liveSync";

describe("live sync helpers", () => {
  it("treats only the latest load sequence as current", () => {
    const loadSeqRef = { current: 0 };
    const first = ++loadSeqRef.current;
    const second = ++loadSeqRef.current;
    expect(isCurrentLoad(loadSeqRef, first)).toBe(false);
    expect(isCurrentLoad(loadSeqRef, second)).toBe(true);
  });

  it("broadcasts live data and platform control updates", () => {
    const data = vi.fn();
    const meta = vi.fn();
    window.addEventListener("bunny-data", data);
    window.addEventListener("bunny-meta", meta);
    notifyLiveData();
    notifyPlatformControls({ datingEnabled: false });
    expect(data).toHaveBeenCalledTimes(1);
    expect(meta).toHaveBeenCalledTimes(1);
    window.removeEventListener("bunny-data", data);
    window.removeEventListener("bunny-meta", meta);
  });
});
