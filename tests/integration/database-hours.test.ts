import { afterEach, describe, expect, it, vi } from "vitest";
import openNext from "./stubs/open-next-worker";
import worker, { DATABASE_HOURS, isDatabaseHours, jobsForCron, MESSAGE_RELEASE_URL, ONBOARDING_REMINDERS_URL, PURGE_CRON, RELEASE_GRACE_MS, TEXT_SWEEP_URL, TICK_CRON, INTERVIEW_SYNC_URL, POSTS_WRITE_URL } from "@/worker";
import { readReleaseSignal, RELEASE_SIGNAL_KEY, signalHeldMessage } from "@/data/platform/release-signal";
import type { R2BucketLike } from "@/data/platform/files";

/**
 * Perf (let Neon sleep, Neon free plan): the one-minute tick touches the database only inside DATABASE_HOURS
 * (07:00 to 22:00 church time) for its scheduled work, and at any hour only while a held message may be due.
 * Held messages still go out on time; the daily jobs still run.
 */

/** A UTC instant from a December (CST, UTC-6) church-time clock reading. */
const cst = (day: number, hour: number, minute: number) => Date.UTC(2026, 11, day, hour + 6, minute);
/** A July (CDT, UTC-5) one. */
const cdt = (day: number, hour: number, minute: number) => Date.UTC(2026, 6, day, hour + 5, minute);
const names = (jobs: { name: string }[]) => jobs.map((j) => j.name);

function fakeBucket(failGet = false) {
  const objects = new Map<string, Uint8Array>();
  const bucket: R2BucketLike & { objects: Map<string, Uint8Array> } = {
    objects,
    async put(key, value) {
      objects.set(key, value instanceof Uint8Array ? value : new Uint8Array(await new Response(value).arrayBuffer()));
    },
    async get(key) {
      if (failGet) throw new Error("r2 down");
      const bytes = objects.get(key);
      return bytes ? { body: new Blob([new Uint8Array(bytes)]).stream(), size: bytes.byteLength } : null;
    },
    async delete(key) {
      objects.delete(key);
    },
  };
  return bucket;
}

describe("database hours", () => {
  it("are 07:00 up to 22:00 church time, in winter and summer", () => {
    expect(DATABASE_HOURS).toEqual({ from: 7, to: 22 });
    expect(isDatabaseHours(new Date(cst(15, 6, 59)))).toBe(false);
    expect(isDatabaseHours(new Date(cst(15, 7, 0)))).toBe(true);
    expect(isDatabaseHours(new Date(cst(15, 21, 59)))).toBe(true);
    expect(isDatabaseHours(new Date(cst(15, 22, 0)))).toBe(false);
    expect(isDatabaseHours(new Date(cdt(15, 7, 0)))).toBe(true);
    expect(isDatabaseHours(new Date(cdt(15, 22, 0)))).toBe(false);
  });
});

describe("the tick skips the database when nothing is due", () => {
  it("outside the hours, with no held message, starts nothing, even on a 15th minute", () => {
    for (const at of [cst(15, 22, 0), cst(15, 23, 15), cst(16, 2, 30), cst(16, 6, 45), cdt(15, 3, 0)]) {
      expect(jobsForCron(TICK_CRON, at, null)).toEqual([]);
    }
  });

  it("inside the hours, between sweeps, with no held message, starts nothing", () => {
    expect(jobsForCron(TICK_CRON, cst(15, 10, 7), null)).toEqual([]);
    expect(jobsForCron(TICK_CRON, cst(15, 21, 59), null)).toEqual([]);
  });

  it("inside the hours, every 15th minute sweeps text and releases (a catch-all while the database is awake)", () => {
    expect(names(jobsForCron(TICK_CRON, cst(15, 7, 0), null))).toEqual(["message_release", "text_sweep", "interview_sync", "posts_write"]);
    expect(names(jobsForCron(TICK_CRON, cst(15, 21, 45), null))).toEqual(["message_release", "text_sweep", "interview_sync", "posts_write"]);
    // E14-REQ-23: not at 03:00 church time, not on minute 7.
    expect(names(jobsForCron(TICK_CRON, cst(16, 3, 0), null))).not.toContain("interview_sync");
    expect(names(jobsForCron(TICK_CRON, cst(16, 3, 0), null))).not.toContain("posts_write");
    expect(names(jobsForCron(TICK_CRON, cst(15, 12, 7), null))).not.toContain("interview_sync");
  });

  it("an old signal (more than the grace after the latest held send time) starts nothing", () => {
    const signal = new Date(cst(15, 21, 0));
    expect(jobsForCron(TICK_CRON, signal.getTime() + RELEASE_GRACE_MS + 60_000, signal)).toEqual([]);
  });

  it("an unreadable signal releases (fails safe)", () => {
    expect(names(jobsForCron(TICK_CRON, cst(16, 3, 1), "unknown"))).toEqual(["message_release"]);
  });
});

describe("held messages still go out on time", () => {
  it("a message held at 21:59 (due 22:04) is released at 22:04, after the hours end", () => {
    const due = new Date(cst(15, 22, 4));
    expect(names(jobsForCron(TICK_CRON, cst(15, 22, 4), due))).toEqual(["message_release"]);
    // ...and on every tick until the grace runs out, then the database is left alone.
    expect(names(jobsForCron(TICK_CRON, cst(15, 22, 14), due))).toEqual(["message_release"]);
    expect(jobsForCron(TICK_CRON, cst(15, 22, 15), due)).toEqual([]);
  });

  it("a message held at 02:30 is released at 02:35, not at 07:00", () => {
    const due = new Date(cst(16, 2, 35));
    expect(names(jobsForCron(TICK_CRON, cst(16, 2, 30), due))).toEqual(["message_release"]);
    expect(names(jobsForCron(TICK_CRON, cst(16, 2, 35), due))).toEqual(["message_release"]);
  });

  it("recording a held message writes its send time to the signal, which the tick reads back", async () => {
    const bucket = fakeBucket();
    expect(await readReleaseSignal(bucket)).toBeNull();
    const due = new Date(cst(15, 22, 4));
    await signalHeldMessage(due, bucket);
    expect(new TextDecoder().decode(bucket.objects.get(RELEASE_SIGNAL_KEY))).toBe(due.toISOString());
    expect(await readReleaseSignal(bucket)).toEqual(due);
    // A later message replaces it; the object holds only the time.
    const later = new Date(due.getTime() + 60_000);
    await signalHeldMessage(later, bucket);
    expect(await readReleaseSignal(bucket)).toEqual(later);
    expect([...bucket.objects.keys()]).toEqual([RELEASE_SIGNAL_KEY]);
  });

  it("a failed signal write never fails the send; a failed read or no bucket is 'unknown'", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { ...fakeBucket(), put: async () => Promise.reject(new Error("r2 down")) };
    await expect(signalHeldMessage(new Date(), broken)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("release_signal.write_failed", { error: "Error" });
    expect(await readReleaseSignal(fakeBucket(true))).toBe("unknown");
    expect(await readReleaseSignal(undefined)).toBe("unknown");
    error.mockRestore();
  });
});

describe("the daily jobs still run", () => {
  it("the onboarding reminders (08:07 to 08:12) fall inside the hours and run with no held message", () => {
    expect(isDatabaseHours(new Date(cst(15, 8, 7)))).toBe(true);
    expect(names(jobsForCron(TICK_CRON, cst(15, 8, 7), null))).toEqual(["message_release", "onboarding_reminders"]);
    expect(names(jobsForCron(TICK_CRON, cdt(15, 8, 12), null))).toEqual(["message_release", "onboarding_reminders"]);
  });

  it("the purge has its own daily cron (02:17 or 03:17 church time): it runs regardless and wakes the database itself", () => {
    expect(names(jobsForCron(PURGE_CRON, Date.UTC(2026, 11, 16, 8, 17), null))).toEqual(["purge"]);
    expect(isDatabaseHours(new Date(Date.UTC(2026, 11, 16, 8, 17)))).toBe(false);
  });
});

describe("the scheduled handler reads the signal from the DOCUMENTS bucket", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const secret = "worker-test-secret-0123456789abcdefghijklmnop";

  async function fire(cron: string, scheduledTime: number, bucket: R2BucketLike) {
    const app = vi.spyOn(openNext, "fetch");
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({ cron, scheduledTime }, { FILE_LINK_SECRET: secret, DOCUMENTS: bucket } as unknown as CloudflareEnv, { waitUntil: (p) => void waits.push(p) });
    await Promise.all(waits);
    return app.mock.calls.map((c) => (c[0] as Request).url);
  }

  it("at night with nothing held, the app (and so the database) is never called", async () => {
    expect(await fire(TICK_CRON, cst(16, 1, 0), fakeBucket())).toEqual([]);
  });

  it("at night with a message due, only the release runs", async () => {
    const bucket = fakeBucket();
    await signalHeldMessage(new Date(cst(15, 22, 4)), bucket);
    expect(await fire(TICK_CRON, cst(15, 22, 5), bucket)).toEqual([MESSAGE_RELEASE_URL]);
  });

  it("the reminders tick and a daytime sweep still run with an empty bucket", async () => {
    expect((await fire(TICK_CRON, cst(15, 8, 7), fakeBucket())).sort()).toEqual([MESSAGE_RELEASE_URL, ONBOARDING_REMINDERS_URL].sort());
    vi.restoreAllMocks();
    expect((await fire(TICK_CRON, cst(15, 12, 30), fakeBucket())).sort()).toEqual([MESSAGE_RELEASE_URL, TEXT_SWEEP_URL, INTERVIEW_SYNC_URL, POSTS_WRITE_URL].sort());
  });
});
