import { afterEach, describe, expect, it, vi } from "vitest";
import openNext from "./stubs/open-next-worker";
import { bearerToken, verifyJobToken } from "@/src/core/job-token";
import worker, { TEXT_SWEEP_URL } from "@/worker";
import { isLogGuarded } from "@/src/core/log";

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
