import { getCloudflareContext } from "@opennextjs/cloudflare";
import { errorFields } from "@/data/core/log";
import type { R2BucketLike } from "./files";

/**
 * The held-message signal (perf: let Neon sleep). The one-minute tick must not touch the database when nothing is due,
 * yet a held message (story 9.4, 5-minute undo window) must go out on time at any hour. So when a message is recorded
 * as Scheduled, its send time is also written here, outside Neon: one small object in the Worker's R2 bucket holding
 * an ISO time and nothing else (no ids, no applicant data). The tick reads it (one R2 read, no database) and runs the
 * release only while a held message may be due (worker.ts `jobsForCron`).
 *
 * The object is overwritten, never listed or deleted; a later message's time replaces an earlier one. Its key is
 * outside the document keys of files.ts (`<kind>/<uuid>`), so no document code can reach it.
 */
export const RELEASE_SIGNAL_KEY = "internal/message-release-due";

/** What the tick knows: the latest held send time, none ever written, or "unknown" (no bucket or a read error). */
export type ReleaseSignal = Date | null | "unknown";

let override: R2BucketLike | null | undefined;

/** Tests: write and read the signal in this bucket; undefined restores the default. */
export function setReleaseSignalBucketForTests(bucket: R2BucketLike | null | undefined) {
  override = bucket;
}

function requestBucket(): R2BucketLike | null {
  if (override !== undefined) return override;
  try {
    return ((getCloudflareContext().env as unknown as { DOCUMENTS?: R2BucketLike }).DOCUMENTS ?? null);
  } catch {
    return null; // Local Node (next dev, next start, e2e): no tick runs there, so there is nothing to signal.
  }
}

/**
 * Records that a held message goes out at `sendAfter`. Never throws: a failed write is logged and the message still
 * goes out on the next tick that touches the database (inside working hours within 15 minutes, otherwise at 7:00).
 */
export async function signalHeldMessage(sendAfter: Date, bucket: R2BucketLike | null = requestBucket()): Promise<void> {
  if (!bucket) return;
  try {
    await bucket.put(RELEASE_SIGNAL_KEY, new TextEncoder().encode(sendAfter.toISOString()), { httpMetadata: { contentType: "text/plain" } });
  } catch (error) {
    console.error("release_signal.write_failed", errorFields(error));
  }
}

/** Reads the signal for the tick. No bucket or any failure is "unknown", so the tick runs the release (fails safe). */
export async function readReleaseSignal(bucket: R2BucketLike | null | undefined): Promise<ReleaseSignal> {
  if (!bucket) return "unknown";
  try {
    const object = await bucket.get(RELEASE_SIGNAL_KEY);
    if (!object) return null;
    const at = new Date((await new Response(object.body).text()).trim());
    return Number.isNaN(at.getTime()) ? "unknown" : at;
  } catch {
    return "unknown";
  }
}
