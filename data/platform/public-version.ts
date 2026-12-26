import { getCloudflareContext } from "@opennextjs/cloudflare";
import { errorFields } from "@/data/core/log";
import type { R2BucketLike } from "./files";

/**
 * The public pages' data version (perf: data/http/public-cache.ts keeps rendered public pages). One small object in the
 * Worker's R2 bucket holding a random id and nothing else. Writing a new one makes every stored page stale at once: the
 * Worker entry writes it after a request that may have saved something, and the post writer after it saves text the
 * public pages show. Its key is outside the document keys of files.ts, so no document code can reach it.
 */
export const PUBLIC_VERSION_KEY = "internal/public-pages-version";

/** R2 takes about one write a second on one key, so a failed write is tried once more after this long. */
const RETRY_AFTER_MS = 1_100;

function requestBucket(): R2BucketLike | null {
  try {
    return (getCloudflareContext().env as unknown as { DOCUMENTS?: R2BucketLike }).DOCUMENTS ?? null;
  } catch {
    return null; // Local Node: nothing is stored there, so there is nothing to make stale.
  }
}

/** Never throws: a failed write is logged, and stored pages still expire by themselves (MAX_AGE_MS). */
export async function markPublicPagesChanged(bucket: R2BucketLike | null = requestBucket(), retryAfterMs = RETRY_AFTER_MS): Promise<void> {
  if (!bucket) return;
  for (const last of [false, true]) {
    try {
      await bucket.put(PUBLIC_VERSION_KEY, new TextEncoder().encode(crypto.randomUUID()), { httpMetadata: { contentType: "text/plain" } });
      return;
    } catch (error) {
      if (last) console.error("public_pages.mark_failed", errorFields(error));
      else await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
    }
  }
}
