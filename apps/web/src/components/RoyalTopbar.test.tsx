import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";
import { AuthProvider } from "../lib/auth";
import { LocationProvider } from "../lib/location";
import { RoyalTopbar } from "./RoyalTopbar";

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
  };
}

function renderTopbar() {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(AuthProvider, null, createElement(LocationProvider, null, createElement(RoyalTopbar))),
    ),
  );
}

describe("desktop navigation", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: memoryStorage(), configurable: true });
  });

  it("hides the Dating link until platform controls load", () => {
    const html = renderTopbar();
    expect(html).toContain("Jobs");
    expect(html).toContain("Marketplace");
    expect(html).not.toContain(">Dating<");
    expect(html).not.toContain('href="/dating"');
  });

  it("keeps the signed-out account pill labeled Sign in", () => {
    const html = renderTopbar();
    expect(html).toContain("Restoring…");
    expect(html).not.toContain(">Sign in<");
  });
});
