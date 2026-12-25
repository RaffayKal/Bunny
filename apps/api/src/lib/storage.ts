import { r2AccessKeyId, r2AccountId, r2BucketName, r2Enabled, r2SecretAccessKey } from "../env.js";
import { bunnyRuntime } from "../runtime.js";
import { randomCode } from "./ids.js";

const R2_PREFIX = "r2:";

type S3ClientLike = {
  send: (command: unknown) => Promise<{ Body?: { transformToByteArray?: () => Promise<Uint8Array> } }>;
};

let r2Client: S3ClientLike | null = null;
let diskUploads: string | null = null;

export function photoStorageBackend() {
  if (bunnyRuntime.uploads) return "r2";
  return r2Enabled() ? "r2" : "disk";
}

async function uploadsDir() {
  if (!diskUploads) {
    const path = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    diskUploads = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../uploads");
  }
  return diskUploads;
}

async function getR2Client() {
  if (!r2Client) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${r2AccountId()}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2AccessKeyId(),
        secretAccessKey: r2SecretAccessKey(),
      },
    }) as unknown as S3ClientLike;
  }
  return r2Client;
}

export function extensionFor(mime: string) {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  return "jpg";
}

export async function storePhotoObject(opts: { jobId: string; mimeType: string; buffer: Buffer }) {
  const filename = `${opts.jobId}-${randomCode("IMG", 8)}.${extensionFor(opts.mimeType)}`;
  const key = `photos/${filename}`;
  if (bunnyRuntime.uploads) {
    await bunnyRuntime.uploads.put(key, opts.buffer, { httpMetadata: { contentType: opts.mimeType } });
    return `${R2_PREFIX}${key}`;
  }
  if (r2Enabled()) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await getR2Client()).send(
      new PutObjectCommand({
        Bucket: r2BucketName(),
        Key: key,
        Body: opts.buffer,
        ContentType: opts.mimeType,
      }),
    );
    return `${R2_PREFIX}${key}`;
  }
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const dir = await uploadsDir();
  await fs.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, filename);
  await fs.writeFile(filePath, opts.buffer);
  return filePath;
}

export async function readStoredPhoto(filePath: string) {
  if (filePath.startsWith(R2_PREFIX)) {
    const key = filePath.slice(R2_PREFIX.length);
    if (bunnyRuntime.uploads) {
      const object = await bunnyRuntime.uploads.get(key);
      if (!object) throw new Error("Photo object was empty");
      return Buffer.from(await object.arrayBuffer());
    }
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const result = await (await getR2Client()).send(
      new GetObjectCommand({
        Bucket: r2BucketName(),
        Key: key,
      }),
    );
    const bytes = await result.Body?.transformToByteArray?.();
    if (!bytes) throw new Error("Photo object was empty");
    return Buffer.from(bytes);
  }
  const fs = await import("node:fs/promises");
  return fs.readFile(filePath);
}

export async function deleteStoredPhoto(filePath: string) {
  if (filePath.startsWith(R2_PREFIX)) {
    const key = filePath.slice(R2_PREFIX.length);
    if (bunnyRuntime.uploads) {
      await bunnyRuntime.uploads.delete(key);
      return;
    }
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await getR2Client()).send(
      new DeleteObjectCommand({
        Bucket: r2BucketName(),
        Key: key,
      }),
    );
    return;
  }
  const fs = await import("node:fs/promises");
  await fs.unlink(filePath).catch(() => undefined);
}

export function setR2ClientForTests(client: S3ClientLike | null) {
  r2Client = client;
}

export function uploadsDirPath() {
  return diskUploads;
}
