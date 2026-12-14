import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * The file storage adapter (AD-11, AD-16). Code reaches stored files only
 * through `getFileStore()`. On Workers it is the private R2 bucket bound as
 * `DOCUMENTS`; in local Node it is a folder on disk; tests swap in memory.
 * No bucket address ever leaves this module: pages get `/files/<token>` links.
 */

export type StoredFile = { body: ReadableStream<Uint8Array>; size: number; contentType: string };

export interface FileStore {
  put(key: string, body: ReadableStream | ArrayBuffer | Uint8Array, meta: { contentType: string; size: number }): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  /** Orphan cleanup now; E06 purge later. */
  delete(key: string): Promise<void>;
}

/** The parts of Cloudflare's R2Bucket binding this adapter uses. */
export type R2BucketLike = {
  put(key: string, value: ReadableStream | ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number; httpMetadata?: { contentType?: string } } | null>;
  delete(key: string): Promise<void>;
};

const SAFE_KEY = /^[a-z]+\/[0-9a-f-]{36}$/;

function assertKey(key: string) {
  if (!SAFE_KEY.test(key)) throw new Error("file store: unexpected key");
}

async function bytesOf(body: ReadableStream | ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

export function r2FileStore(bucket: R2BucketLike): FileStore {
  return {
    async put(key, body, meta) {
      assertKey(key);
      await bucket.put(key, body, { httpMetadata: { contentType: meta.contentType } });
    },
    async get(key) {
      assertKey(key);
      const object = await bucket.get(key);
      if (!object) return null;
      return { body: object.body, size: object.size, contentType: object.httpMetadata?.contentType ?? "application/octet-stream" };
    },
    async delete(key) {
      assertKey(key);
      await bucket.delete(key);
    },
  };
}

/** In memory, for tests. */
export function memoryFileStore(): FileStore & { keys(): string[] } {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    async put(key, body, meta) {
      assertKey(key);
      objects.set(key, { bytes: await bytesOf(body), contentType: meta.contentType });
    },
    async get(key) {
      assertKey(key);
      const found = objects.get(key);
      return found ? { body: streamOf(found.bytes), size: found.bytes.byteLength, contentType: found.contentType } : null;
    },
    async delete(key) {
      assertKey(key);
      objects.delete(key);
    },
    keys: () => [...objects.keys()],
  };
}

/** A folder on disk, for local Node (`next dev`, `next start`, e2e). Never used on Workers. */
export function diskFileStore(root: string): FileStore {
  // Node modules load lazily so the Worker bundle never needs them.
  const fs = () => import("node:fs/promises");
  const path = async (key: string) => (await import("node:path")).join(root, key);
  return {
    async put(key, body, meta) {
      assertKey(key);
      const { mkdir, writeFile } = await fs();
      const file = await path(key);
      await mkdir((await import("node:path")).dirname(file), { recursive: true });
      await writeFile(file, await bytesOf(body));
      await writeFile(`${file}.json`, JSON.stringify({ contentType: meta.contentType }));
    },
    async get(key) {
      assertKey(key);
      const { readFile } = await fs();
      const file = await path(key);
      try {
        const bytes = new Uint8Array(await readFile(file));
        const meta = JSON.parse(await readFile(`${file}.json`, "utf8")) as { contentType: string };
        return { body: streamOf(bytes), size: bytes.byteLength, contentType: meta.contentType };
      } catch (error) {
        if ((error as { code?: string }).code === "ENOENT") return null;
        throw error;
      }
    },
    async delete(key) {
      assertKey(key);
      const { rm } = await fs();
      const file = await path(key);
      await rm(file, { force: true });
      await rm(`${file}.json`, { force: true });
    },
  };
}

let override: FileStore | null = null;

/** Tests: use this store instead of the real one; null restores the default. */
export function setFileStoreForTests(store: FileStore | null) {
  override = store;
}

function cloudflareEnv(): Record<string, unknown> | null {
  try {
    return getCloudflareContext().env as unknown as Record<string, unknown>;
  } catch {
    return null; // Not running inside a Cloudflare request (local Node, tests).
  }
}

/** The file store for this request. On Workers a missing `DOCUMENTS` binding is an error, never a fallback. */
export function getFileStore(): FileStore {
  if (override) return override;
  const env = cloudflareEnv();
  if (env) {
    const bucket = env.DOCUMENTS as R2BucketLike | undefined;
    if (!bucket) throw new Error("The DOCUMENTS file storage binding is missing.");
    return r2FileStore(bucket);
  }
  return diskFileStore(process.env.FILE_STORE_DIR || ".data/files");
}
