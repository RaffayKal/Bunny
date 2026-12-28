import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bunnyRuntime,
  clearCloudflareRuntime,
  runWithCloudflareRuntime,
  type BunnyAiBinding,
} from "../src/runtime.ts";
import {
  handleWorkerFetch,
  resetWorkerIsolateStateForTests,
  setWorkerBootstrapForTests,
  type WorkerEnv,
} from "../src/workerHandler.ts";

const previousJwt = process.env.JWT_SECRET;
const previousRuntime = process.env.BUNNY_RUNTIME;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function aiBinding(label: string): BunnyAiBinding {
  return {
    run: async () => ({ response: label }),
  };
}

function workerEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    JWT_SECRET: "test-secret",
    ALLOWED_ORIGINS: "https://playbunny.app",
    AI: aiBinding("default"),
    ...overrides,
  };
}

function request(path = "/api/health", init?: RequestInit) {
  return new Request(`https://api.playbunny.app${path}`, init);
}

describe("Cloudflare Worker isolate concurrency", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = "test-secret";
    resetWorkerIsolateStateForTests();
    setWorkerBootstrapForTests(async () => undefined);
    clearCloudflareRuntime();
  });

  afterEach(() => {
    resetWorkerIsolateStateForTests();
    clearCloudflareRuntime();
    if (previousJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwt;
    if (previousRuntime === undefined) delete process.env.BUNNY_RUNTIME;
    else process.env.BUNNY_RUNTIME = previousRuntime;
  });

  it("lets a healthy request finish while another request is stalled", async () => {
    let releaseHang: (() => void) | undefined;
    const hung = handleWorkerFetch(
      request("/api/slow"),
      workerEnv(),
      () =>
        new Promise<Response>((resolve) => {
          releaseHang = () => resolve(new Response("late"));
        }),
      { timeoutMs: 5_000 },
    );

    await delay(20);
    const healthy = await handleWorkerFetch(
      request("/api/health"),
      workerEnv(),
      async () => new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } }),
    );

    expect(healthy.status).toBe(200);
    expect(await healthy.json()).toEqual({ ok: true });

    releaseHang?.();
    const hungResponse = await hung;
    expect(hungResponse.status).toBe(200);
    expect(await hungResponse.text()).toBe("late");
  });

  it("does not wedge later requests after a stalled request times out", async () => {
    const hung = handleWorkerFetch(
      request("/api/slow"),
      workerEnv(),
      () => new Promise<Response>(() => undefined),
      { timeoutMs: 40 },
    );

    const timedOut = await hung;
    expect(timedOut.status).toBe(504);
    expect(await timedOut.json()).toEqual({ error: "Request timed out" });

    const healthy = await handleWorkerFetch(
      request("/api/health"),
      workerEnv(),
      async () => new Response("recovered"),
    );
    expect(healthy.status).toBe(200);
    expect(await healthy.text()).toBe("recovered");
  });

  it("does not wedge later requests after a client abort", async () => {
    const controller = new AbortController();
    const aborted = handleWorkerFetch(
      request("/api/slow", { signal: controller.signal }),
      workerEnv(),
      () => new Promise<Response>(() => undefined),
      { timeoutMs: 5_000 },
    );

    await delay(20);
    controller.abort();
    const abortedResponse = await aborted;
    expect(abortedResponse.status).toBe(499);
    expect(await abortedResponse.json()).toEqual({ error: "Request aborted" });

    const healthy = await handleWorkerFetch(
      request("/api/health"),
      workerEnv(),
      async () => new Response("after-abort"),
    );
    expect(healthy.status).toBe(200);
    expect(await healthy.text()).toBe("after-abort");
  });

  it("serves a burst of concurrent requests without head-of-line blocking", async () => {
    const started = Date.now();
    const responses = await Promise.all(
      Array.from({ length: 25 }, (_, index) =>
        handleWorkerFetch(request(`/api/item/${index}`), workerEnv(), async () => {
          await delay(30);
          return new Response(String(index));
        }),
      ),
    );
    const elapsed = Date.now() - started;

    expect(responses).toHaveLength(25);
    expect(await Promise.all(responses.map((response) => response.text()))).toEqual(
      Array.from({ length: 25 }, (_, index) => String(index)),
    );
    expect(elapsed).toBeLessThan(400);
  });

  it("does not reuse a bootstrap promise from a finished request", async () => {
    let boots = 0;
    setWorkerBootstrapForTests(async () => {
      boots += 1;
    });

    const first = await handleWorkerFetch(
      request("/api/auth/providers"),
      workerEnv(),
      async () => new Response(JSON.stringify({ providers: ["google"] }), { headers: { "content-type": "application/json" } }),
    );
    expect(first.status).toBe(200);

    const second = await handleWorkerFetch(
      request("/api/auth/oauth/exchange", { method: "OPTIONS" }),
      workerEnv(),
      async () => new Response(null, { status: 204 }),
    );
    expect(second.status).toBe(204);
    expect(boots).toBe(1);
  });

  it("retries cold-start bootstrap after a transient failure", async () => {
    let attempts = 0;
    setWorkerBootstrapForTests(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("D1 unavailable during cold start");
    });

    await expect(
      handleWorkerFetch(request(), workerEnv(), async () => new Response("nope")),
    ).rejects.toThrow(/D1 unavailable during cold start/);

    const recovered = await handleWorkerFetch(
      request(),
      workerEnv(),
      async () => new Response("ready"),
    );
    expect(attempts).toBe(2);
    expect(recovered.status).toBe(200);
    expect(await recovered.text()).toBe("ready");
  });

  it("keeps DB, R2, and AI bindings accurate across overlapping requests", async () => {
    const seen: Array<{ ai?: unknown; d1?: string; uploads?: string }> = [];

    const first = handleWorkerFetch(
      request("/api/one"),
      workerEnv({
        AI: aiBinding("ai-one"),
        DB: { marker: "d1-one" } as WorkerEnv["DB"],
        UPLOADS: { marker: "r2-one" } as WorkerEnv["UPLOADS"],
      }),
      async () => {
        await delay(40);
        seen.push({
          ai: bunnyRuntime.ai ? await bunnyRuntime.ai.run("model", {}) : undefined,
          d1: (bunnyRuntime.d1 as { marker?: string } | undefined)?.marker,
          uploads: (bunnyRuntime.uploads as { marker?: string } | undefined)?.marker,
        });
        return new Response("one");
      },
    );

    const second = handleWorkerFetch(
      request("/api/two"),
      workerEnv({
        AI: aiBinding("ai-two"),
        DB: { marker: "d1-two" } as WorkerEnv["DB"],
        UPLOADS: { marker: "r2-two" } as WorkerEnv["UPLOADS"],
      }),
      async () => {
        await delay(10);
        seen.push({
          ai: bunnyRuntime.ai ? await bunnyRuntime.ai.run("model", {}) : undefined,
          d1: (bunnyRuntime.d1 as { marker?: string } | undefined)?.marker,
          uploads: (bunnyRuntime.uploads as { marker?: string } | undefined)?.marker,
        });
        return new Response("two");
      },
    );

    const [one, two] = await Promise.all([first, second]);
    expect(await one.text()).toBe("one");
    expect(await two.text()).toBe("two");
    expect(seen).toEqual([
      { ai: { response: "ai-two" }, d1: "d1-two", uploads: "r2-two" },
      { ai: { response: "ai-one" }, d1: "d1-one", uploads: "r2-one" },
    ]);
  });

  it("preserves the OAuth HTML handoff CSP so the inline redirect script can run", async () => {
    const handoffCsp =
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
    const response = await handleWorkerFetch(
      request("/api/auth/oauth/google/callback"),
      workerEnv(),
      async () =>
        new Response("<html></html>", {
          status: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "referrer-policy": "no-referrer",
            "content-security-policy": handoffCsp,
          },
        }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toBe(handoffCsp);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("reads per-request runtime bindings from AsyncLocalStorage", async () => {
    const first = runWithCloudflareRuntime({ ai: aiBinding("alpha") }, async () => {
      await delay(20);
      return bunnyRuntime.ai?.run("model", {});
    });
    const second = runWithCloudflareRuntime({ ai: aiBinding("beta") }, async () => {
      await delay(5);
      return bunnyRuntime.ai?.run("model", {});
    });

    await expect(Promise.all([first, second])).resolves.toEqual([{ response: "alpha" }, { response: "beta" }]);
  });
});
