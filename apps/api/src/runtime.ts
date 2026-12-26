import { AsyncLocalStorage } from "node:async_hooks";

export type BunnyD1 = ConstructorParameters<typeof import("@prisma/adapter-d1").PrismaD1>[0];

export type BunnyR2Object = {
  arrayBuffer: () => Promise<ArrayBuffer>;
};

export type BunnyR2Bucket = {
  put: (
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | Blob | ReadableStream,
    options?: { httpMetadata?: { contentType?: string } },
  ) => Promise<unknown>;
  get: (key: string) => Promise<BunnyR2Object | null>;
  delete: (key: string) => Promise<void>;
};

export type BunnyAiBinding = {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
};

export type CloudflareRuntimeBindings = {
  d1?: BunnyD1;
  uploads?: BunnyR2Bucket;
  ai?: BunnyAiBinding;
};

const isolateRuntime: CloudflareRuntimeBindings = {};
const requestRuntime = new AsyncLocalStorage<CloudflareRuntimeBindings>();

function currentRuntime(): CloudflareRuntimeBindings {
  return requestRuntime.getStore() ?? isolateRuntime;
}

export const bunnyRuntime: CloudflareRuntimeBindings = {
  get d1() {
    return currentRuntime().d1;
  },
  get uploads() {
    return currentRuntime().uploads;
  },
  get ai() {
    return currentRuntime().ai;
  },
};

export function bindCloudflareRuntime(opts: CloudflareRuntimeBindings) {
  isolateRuntime.d1 = opts.d1;
  isolateRuntime.uploads = opts.uploads;
  isolateRuntime.ai = opts.ai;
}

export function runWithCloudflareRuntime<T>(opts: CloudflareRuntimeBindings, fn: () => T): T {
  bindCloudflareRuntime(opts);
  return requestRuntime.run(
    {
      d1: opts.d1,
      uploads: opts.uploads,
      ai: opts.ai,
    },
    fn,
  );
}

export function clearCloudflareRuntime() {
  isolateRuntime.d1 = undefined;
  isolateRuntime.uploads = undefined;
  isolateRuntime.ai = undefined;
}
