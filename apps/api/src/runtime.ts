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

export const bunnyRuntime: {
  d1?: BunnyD1;
  uploads?: BunnyR2Bucket;
  ai?: BunnyAiBinding;
} = {};

export function bindCloudflareRuntime(opts: { d1?: BunnyD1; uploads?: BunnyR2Bucket; ai?: BunnyAiBinding }) {
  bunnyRuntime.d1 = opts.d1;
  bunnyRuntime.uploads = opts.uploads;
  bunnyRuntime.ai = opts.ai;
}

export function clearCloudflareRuntime() {
  bunnyRuntime.d1 = undefined;
  bunnyRuntime.uploads = undefined;
  bunnyRuntime.ai = undefined;
}
