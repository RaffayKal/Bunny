import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { AuthProvider } from "../lib/auth";
import { LocationProvider } from "../lib/location";
import { LocationDiscoverControls } from "./LocationDiscoverControls";
import { LocationToggle } from "./LocationToggle";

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

function render(node: ReturnType<typeof createElement>) {
  return renderToStaticMarkup(
    createElement(AuthProvider, null, createElement(LocationProvider, null, node)),
  );
}

describe("use my location toggle", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: memoryStorage(), configurable: true });
  });

  it("renders an accessible off switch and every radius option", () => {
    const html = render(createElement(LocationDiscoverControls));
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('aria-label="Use my location"');
    expect(html).toContain("Use my location");
    expect(html).toContain("Location off");
    expect(html).toContain(">OFF<");
    expect(html).toContain("Any distance");
    expect(html).toContain(">5 mi<");
    expect(html).toContain(">10 mi<");
    expect(html).toContain(">25 mi<");
    expect(html).toContain(">50 mi<");
    expect(html).toContain(">100 mi<");
    expect(html).not.toContain("Showing closest first");
  });

  it("shows a clear on state on the switch itself", () => {
    const html = renderToStaticMarkup(
      createElement(LocationToggle, { checked: true, onToggle: () => undefined }),
    );
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Location on");
    expect(html).toContain(">ON<");
    expect(html).toContain("is-on");
  });
});
