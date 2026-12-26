import { afterEach, describe, expect, it, vi } from "vitest";
import openNext from "./stubs/open-next-worker";
import { bearerToken, verifyJobToken } from "@/data/core/job-token";
import worker, { jobForCron, jobsForCron, MESSAGE_RELEASE_URL, PURGE_CRON, PURGE_URL, TICK_CRON, TEXT_SWEEP_URL, INTERVIEW_SYNC_URL, POSTS_WRITE_URL } from "@/worker";
import { readFileSync } from "node:fs";
import { isLogGuarded } from "@/data/core/log";

const env = {} as CloudflareEnv;

describe("INV-10 / retro A10: the Worker entry redirects before the app runs", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("answers an http:// request with a 308 to https and never calls the app", async () => {
    const app = vi.spyOn(openNext, "fetch");
    const response = await worker.fetch(new Request("http://preview.example.workers.dev/users?x=1"), env, {});
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://preview.example.workers.dev/users?x=1");
    expect(app).not.toHaveBeenCalled();
  });

  it("passes an https:// request to the app with env and ctx untouched", async () => {
    const app = vi.spyOn(openNext, "fetch");
    const ctx = { waitUntil: () => {} };
    const request = new Request("https://preview.example.workers.dev/");
    const response = await worker.fetch(request, env, ctx);
    expect(await response.text()).toBe("app");
    expect(app).toHaveBeenCalledWith(request, env, ctx);
  });
});

describe("story 2.5: the cron handler starts the text sweep through the app's own fetch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const secret = "worker-test-secret-0123456789abcdefghijklmnop";

  it("POSTs /internal/text-sweep with a valid 60-second job token, inside waitUntil", async () => {
    const app = vi.spyOn(openNext, "fetch");
    const waits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) };
    const cronEnv = { FILE_LINK_SECRET: secret } as CloudflareEnv;
    await worker.scheduled({}, cronEnv, ctx);
    expect(waits).toHaveLength(1);
    await Promise.all(waits);

    expect(app).toHaveBeenCalledTimes(1);
    const [request, passedEnv, passedCtx] = app.mock.calls[0] as [Request, unknown, unknown];
    expect(request.method).toBe("POST");
    expect(request.url).toBe(TEXT_SWEEP_URL);
    expect(new URL(request.url).pathname).toBe("/internal/text-sweep");
    expect(passedEnv).toBe(cronEnv);
    expect(passedCtx).toBe(ctx);
    const token = bearerToken(request.headers.get("authorization"));
    expect(await verifyJobToken(token, "text_sweep", new Date(), secret)).toBe(true);
    expect(await verifyJobToken(token, "text_sweep", new Date(Date.now() + 61_000), secret)).toBe(false);
  });

  it("story 6.7, 9.4: the daily cron POSTs /internal/purge with a purge token; the one-minute tick releases held messages and, on the 15th minute, also sweeps", async () => {
    const app = vi.spyOn(openNext, "fetch");
    const waits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) };
    const cronEnv = { FILE_LINK_SECRET: secret } as CloudflareEnv;
    // 18:xx UTC is 12:xx in Chicago: inside DATABASE_HOURS. No DOCUMENTS bucket here, so the signal is "unknown" and every tick releases.
    const at = (minute: number) => Date.UTC(2026, 11, 15, 18, minute);
    await worker.scheduled({ cron: PURGE_CRON, scheduledTime: at(17) }, cronEnv, ctx);
    await worker.scheduled({ cron: TICK_CRON, scheduledTime: at(7) }, cronEnv, ctx);
    await worker.scheduled({ cron: TICK_CRON, scheduledTime: at(15) }, cronEnv, ctx);
    await worker.scheduled({ cron: TICK_CRON, scheduledTime: at(0) }, cronEnv, ctx);
    await Promise.all(waits);
    const requests = app.mock.calls.map((c) => c[0] as Request);
    // purge 1 + tick(:07) 1 + tick(:15) 4 + tick(:00) 4 (release, text sweep, interview sync, posts write)
    expect(requests).toHaveLength(10);
    const purge = requests.find((r) => r.url === PURGE_URL)!;
    expect(new URL(purge.url).pathname).toBe("/internal/purge");
    const token = bearerToken(purge.headers.get("authorization"));
    expect(await verifyJobToken(token, "purge", new Date(), secret)).toBe(true);
    expect(await verifyJobToken(token, "text_sweep", new Date(), secret)).toBe(false);
    expect(requests.filter((r) => r.url === MESSAGE_RELEASE_URL)).toHaveLength(3);
    expect(requests.filter((r) => r.url === TEXT_SWEEP_URL)).toHaveLength(2);
    expect(requests.filter((r) => r.url === INTERVIEW_SYNC_URL)).toHaveLength(2);
    const sync = requests.find((r) => r.url === INTERVIEW_SYNC_URL)!;
    expect(new URL(sync.url).pathname).toBe("/internal/interview-sync");
    const syncToken = bearerToken(sync.headers.get("authorization"));
    expect(await verifyJobToken(syncToken, "interview_sync", new Date(), secret)).toBe(true);
    expect(await verifyJobToken(syncToken, "text_sweep", new Date(), secret)).toBe(false);
    expect(await verifyJobToken(token, "interview_sync", new Date(), secret)).toBe(false);
    expect(requests.filter((r) => r.url === POSTS_WRITE_URL)).toHaveLength(2);
    const write = requests.find((r) => r.url === POSTS_WRITE_URL)!;
    expect(new URL(write.url).pathname).toBe("/internal/posts-write");
    const writeToken = bearerToken(write.headers.get("authorization"));
    expect(await verifyJobToken(writeToken, "posts_write", new Date(), secret)).toBe(true);
    expect(await verifyJobToken(writeToken, "text_sweep", new Date(), secret)).toBe(false);
    expect(await verifyJobToken(token, "posts_write", new Date(), secret)).toBe(false);
    const release = requests.find((r) => r.url === MESSAGE_RELEASE_URL)!;
    expect(new URL(release.url).pathname).toBe("/internal/message-release");
    const releaseToken = bearerToken(release.headers.get("authorization"));
    expect(await verifyJobToken(releaseToken, "message_release", new Date(), secret)).toBe(true);
    expect(await verifyJobToken(releaseToken, "text_sweep", new Date(), secret)).toBe(false);
  });

  it("story 9.4: one failing job on the tick never stops the other", async () => {
    // Fail by URL, not by call order: each job signs its token first (WebCrypto), so which one fetches first is not fixed.
    const app = vi.spyOn(openNext, "fetch").mockImplementation(async (request) => {
      if (request.url === MESSAGE_RELEASE_URL) throw new Error("boom");
      return new Response("app");
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({ cron: TICK_CRON, scheduledTime: Date.UTC(2026, 11, 15, 18, 30) }, { FILE_LINK_SECRET: secret } as CloudflareEnv, { waitUntil: (p) => void waits.push(p) });
    await Promise.all(waits);
    expect(app).toHaveBeenCalledTimes(4);
    expect(error).toHaveBeenCalledWith("message_release.failed", { error: "Error" });
  });

  it("perf: a sweep tick visits the public pages after its jobs; other ticks do not", async () => {
    const app = vi.spyOn(openNext, "fetch").mockImplementation(async () => new Response("ok"));
    const env = { FILE_LINK_SECRET: secret, BETTER_AUTH_URL: "https://jobs.example.org" } as unknown as CloudflareEnv;
    const fire = async (minute: number) => {
      const waits: Promise<unknown>[] = [];
      app.mockClear();
      await worker.scheduled({ cron: TICK_CRON, scheduledTime: Date.UTC(2026, 11, 15, 18, minute) }, env, { waitUntil: (p) => void waits.push(p) });
      await Promise.all(waits);
      return app.mock.calls.map((c) => (c[0] as Request).url);
    };
    expect((await fire(30)).slice(-2)).toEqual(["https://jobs.example.org/jobs", "https://jobs.example.org/embed/jobs"]);
    expect((await fire(31)).filter((u) => u.startsWith("https://jobs.example.org"))).toEqual([]);
  });

  it("story 6.7, 9.4: every cron in wrangler.jsonc (production and preview) is one the Worker dispatches, and both are scheduled in each", () => {
    const config = readFileSync("wrangler.jsonc", "utf8");
    const lists = [...config.matchAll(/"crons":\s*\[([^\]]*)\]/g)].map((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((c) => c[1]));
    expect(lists).toHaveLength(2);
    for (const crons of lists) {
      expect([...crons].sort()).toEqual([PURGE_CRON, TICK_CRON].sort());
      expect(crons.map((c) => jobForCron(c).name).sort()).toEqual(["message_release", "purge"]);
    }
    expect(jobForCron(PURGE_CRON)).toEqual({ name: "purge", url: PURGE_URL });
    expect(jobForCron(TICK_CRON)).toEqual({ name: "message_release", url: MESSAGE_RELEASE_URL });
    // The tick's minute-15 branch (AD-E9-1); an unknown cron string still means the text sweep.
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 11, 15, 18, 45)).map((j) => j.name)).toEqual(["message_release", "text_sweep", "interview_sync", "posts_write"]);
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 11, 15, 18, 46)).map((j) => j.name)).toEqual(["message_release"]);
    expect(jobsForCron("*/15 * * * *").map((j) => j.name)).toEqual(["text_sweep"]);
    // Story 8.7: the onboarding reminders ride the tick that falls at 08:07 church time (14:07 UTC in winter, 13:07 in summer).
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 11, 15, 14, 7)).map((j) => j.name)).toEqual(["message_release", "onboarding_reminders"]);
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 11, 15, 14, 12)).map((j) => j.name)).toContain("onboarding_reminders");
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 11, 15, 14, 13)).map((j) => j.name)).toEqual(["message_release"]);
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 11, 15, 13, 7)).map((j) => j.name)).toEqual(["message_release"]);
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 6, 15, 13, 7)).map((j) => j.name)).toEqual(["message_release", "onboarding_reminders"]);
    expect(jobsForCron(TICK_CRON, Date.UTC(2026, 6, 15, 14, 7)).map((j) => j.name)).toEqual(["message_release"]);
  });

  it("without the secret it calls nothing and never throws", async () => {
    const app = vi.spyOn(openNext, "fetch");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("FILE_LINK_SECRET", "");
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({}, {} as CloudflareEnv, { waitUntil: (p) => void waits.push(p) });
    await Promise.all(waits);
    expect(app).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("text_sweep.failed", { error: "Error" });
  });
});

describe("launch-check item 9: the Worker entry guards the console", () => {
  it("loading the Worker installs the log guard on the global console", () => {
    expect(isLogGuarded(console)).toBe(true);
  });
});
