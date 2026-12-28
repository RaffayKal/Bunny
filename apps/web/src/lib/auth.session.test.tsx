/** @vitest-environment jsdom */
import { createElement, StrictMode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth";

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

function Probe() {
  const { user, loading } = useAuth();
  return createElement("div", null, loading ? "loading" : user ? `user:${user.email}` : "signed-out");
}

const sessionUser = {
  id: "user-1",
  email: "maya@bunny.app",
  name: "Maya Chen",
};

describe("session restore", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
    localStorage.setItem("bunny_token", "stored-token");
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function renderAuth() {
    await act(async () => {
      root.render(createElement(StrictMode, null, createElement(AuthProvider, null, createElement(Probe))));
    });
  }

  it("keeps the stored token and retries after a 503", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      calls += 1;
      if (calls <= 2) return Promise.resolve(new Response(JSON.stringify({ error: "Unavailable" }), { status: 503 }));
      return Promise.resolve(new Response(JSON.stringify({ user: sessionUser }), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderAuth();
    expect(host.textContent).toBe("loading");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");
    expect(host.textContent).toBe("user:maya@bunny.app");
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/api/auth/me");
  });

  it("keeps the stored token and retries after a network failure", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      calls += 1;
      if (calls <= 2) return Promise.reject(new TypeError("Failed to fetch"));
      return Promise.resolve(new Response(JSON.stringify({ user: sessionUser }), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderAuth();
    expect(host.textContent).toBe("loading");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");
    expect(host.textContent).toBe("user:maya@bunny.app");
  });

  it("clears the token on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ error: "Please sign in to continue" }), { status: 401 }))));
    await renderAuth();
    await act(async () => {
      await Promise.resolve();
    });
    expect(localStorage.getItem("bunny_token")).toBeNull();
    expect(host.textContent).toBe("signed-out");
  });

  it("still requests /api/auth/me when a stored token exists under StrictMode", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ user: sessionUser }), { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    await renderAuth();
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("/api/auth/me"))).toBe(true);
    expect(host.textContent).toBe("user:maya@bunny.app");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");
  });

  it("applies a successful restore even if the window refocuses while /api/auth/me is in flight", async () => {
    const pending: Array<(value: Response) => void> = [];
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          pending.push(resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await renderAuth();
    expect(host.textContent).toBe("loading");

    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });

    await act(async () => {
      for (const resolve of pending) {
        resolve(new Response(JSON.stringify({ user: sessionUser }), { status: 200 }));
      }
      await Promise.resolve();
    });
    expect(host.textContent).toBe("user:maya@bunny.app");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");
  });

  it("stops restoring after an 8s timeout and one retry, and keeps the token", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    await renderAuth();
    expect(host.textContent).toBe("loading");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(host.textContent).toBe("loading");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(host.textContent).toBe("signed-out");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");
  });

  it("retries once after a hung restore and then shows the signed-in user", async () => {
    vi.useFakeTimers();
    let allowSuccess = false;
    const fetchMock = vi.fn().mockImplementation(() => {
      if (!allowSuccess) return new Promise(() => undefined);
      return Promise.resolve(new Response(JSON.stringify({ user: sessionUser }), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    await renderAuth();
    expect(host.textContent).toBe("loading");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    allowSuccess = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(host.textContent).toBe("user:maya@bunny.app");
    expect(localStorage.getItem("bunny_token")).toBe("stored-token");
  });
});
