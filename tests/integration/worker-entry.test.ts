import { afterEach, describe, expect, it, vi } from "vitest";
import openNext from "./stubs/open-next-worker";
import worker from "@/worker";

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
