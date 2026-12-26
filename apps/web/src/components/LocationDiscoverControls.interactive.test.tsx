/** @vitest-environment jsdom */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../lib/auth";
import { LocationProvider } from "../lib/location";
import { LocationDiscoverControls } from "./LocationDiscoverControls";

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
}

describe("radius selection without coordinates", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: memoryStorage(), configurable: true });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function renderControls() {
    await act(async () => {
      root.render(createElement(AuthProvider, null, createElement(LocationProvider, null, createElement(LocationDiscoverControls))));
    });
  }

  it("asks for location when a radius is chosen and shows a notice if location is denied", async () => {
    const getCurrentPosition = vi.fn((_success, error) => {
      error?.({ code: 1, message: "denied" });
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    await renderControls();
    const select = container.querySelector('select[aria-label="Distance"]') as HTMLSelectElement;
    expect(select).toBeTruthy();
    await act(async () => {
      select.value = "10";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(getCurrentPosition).toHaveBeenCalled();
    expect(container.textContent).toContain("Turn on Use my location to filter within 10 miles");
  });

  it("turns Use my location on and off with a single click", async () => {
    const getCurrentPosition = vi.fn((success) => {
      success({ coords: { latitude: 39.2721, longitude: -76.7319 } });
    });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    await renderControls();
    const toggle = container.querySelector('[aria-label="Use my location"]') as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await act(async () => {
      toggle.click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain("Showing closest first");

    await act(async () => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(container.textContent).not.toContain("Showing closest first");
  });
});
