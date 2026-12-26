import { describe, expect, it, vi } from "vitest";
import { MAX_AGE_MS, storedPath, warmPublicPages, withPublicPages } from "@/data/http/public-cache";
import { markPublicPagesChanged, PUBLIC_VERSION_KEY } from "@/data/platform/public-version";
import type { R2BucketLike } from "@/data/platform/files";

/** Perf: stored public pages are only for visitors with no session, and never outlive a save, a deploy or the day. */

const ROLE = "0198c0de-0000-7000-8000-000000000001";
const NOW = new Date("2026-12-22T18:00:00Z");

function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const bucket: R2BucketLike = {
    async put(key, value) {
      objects.set(key, value as Uint8Array);
    },
    async get(key) {
      const bytes = objects.get(key);
      return bytes ? { body: new Response(bytes.slice()).body!, size: bytes.length } : null;
    },
    async delete(key) {
      objects.delete(key);
    },
  };
  return { objects, bucket };
}

function setup(answer: (request: Request) => Response = () => page("<html>v1</html>")) {
  const { objects, bucket } = memoryBucket();
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) };
  const app = vi.fn(async (request: Request) => answer(request));
  const env = { DOCUMENTS: bucket, CF_VERSION_METADATA: { id: "deploy-1" } };
  const send = async (path: string, init: RequestInit = {}, now = NOW, deploy = "deploy-1") => {
    const response = await withPublicPages(new Request(`https://jobs.example.org${path}`, init), { ...env, CF_VERSION_METADATA: { id: deploy } }, ctx, app, now);
    await Promise.all(waits.splice(0));
    return response;
  };
  const warm = async (now = NOW) => {
    await warmPublicPages("https://jobs.example.org", env, ctx, app, now);
    await Promise.all(waits.splice(0));
  };
  return { objects, app, send, warm };
}

const page = (body: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "x-content-type-options": "nosniff", ...headers } });

const get = (path: string, headers: Record<string, string> = {}) => storedPath(new Request(`https://jobs.example.org${path}`, { headers }));

describe("what may be stored", () => {
  it("is the public list, a job page, the share images and the embed, whatever the job pages' query", () => {
    expect(get("/jobs?source=facebook&fbclid=abc")).toBe("/jobs");
    expect(get(`/jobs/${ROLE}?source=indeed`)).toBe(`/jobs/${ROLE}`);
    expect(get(`/jobs/${ROLE}/opengraph-image`)).toBe(`/jobs/${ROLE}/opengraph-image`);
    expect(get("/jobs/opengraph-image")).toBe("/jobs/opengraph-image");
    expect(get("/embed/jobs")).toBe("/embed/jobs");
    expect(get("/sign-in")).toBe("/sign-in");
    expect(get("/embed/jobs?utm_source=Facebook&x=1")).toBe("/embed/jobs?source=facebook");
  });

  it("never the apply form, /my, sign-in with a query, staff pages, a preview, a filtered embed or an unknown source", () => {
    for (const path of [`/jobs/${ROLE}/apply`, `/jobs/${ROLE}/apply/send`, "/my", "/sign-in?error=INVALID_TOKEN", "/sign-in?next=/roles", "/", "/roles", "/jobs/feed.xml", "/jobs/not-an-id", `/preview/jobs/${ROLE}`, "/embed/jobs?department=Kids", "/embed/jobs?source=made-up", "/jobs?_rsc=1"]) {
      expect(get(path), path).toBeNull();
    }
  });

  it("never a request with a cookie or authorization, a client navigation, or anything but GET", () => {
    const refused: Record<string, string>[] = [{ cookie: "a=b" }, { authorization: "Bearer x" }, { rsc: "1" }, { "next-router-prefetch": "1" }, { "next-action": "x" }];
    for (const headers of refused) expect(get("/jobs", headers), JSON.stringify(headers)).toBeNull();
    for (const method of ["HEAD", "POST"]) expect(storedPath(new Request("https://jobs.example.org/jobs", { method })), method).toBeNull();
  });
});

describe("stored pages", () => {
  it("answers the second visit without the app, with the same headers, and renders without the visitor's headers", async () => {
    const { app, send } = setup();
    const first = await send("/jobs?source=facebook", { headers: { "cf-connecting-ip": "203.0.113.9", referer: "https://facebook.com/" } });
    expect(await first.text()).toBe("<html>v1</html>");
    const rendered = app.mock.calls[0]![0];
    expect(rendered.url).toBe("https://jobs.example.org/jobs");
    expect([...rendered.headers.keys()].sort()).toEqual(["accept", "user-agent"]);
    const second = await send("/jobs");
    expect(await second.text()).toBe("<html>v1</html>");
    expect(second.headers.get("x-content-type-options")).toBe("nosniff");
    expect(second.headers.get("x-public-page")).toBe("stored");
    expect(app).toHaveBeenCalledTimes(1);
  });

  it("is never used after a save, a deploy or a new church day", async () => {
    const { app, send } = setup();
    await send("/jobs");
    await send("/roles/x", { method: "POST" });
    await send("/jobs");
    expect(app).toHaveBeenCalledTimes(3);
    await send("/jobs", {}, NOW, "deploy-2");
    expect(app).toHaveBeenCalledTimes(4);
    // Old but otherwise current: see below.
    // 05:30 and 06:30 UTC are either side of midnight in Chicago.
    await send("/jobs", {}, new Date("2026-12-23T05:30:00Z"), "deploy-2");
    await send("/jobs", {}, new Date("2026-12-23T06:15:00Z"), "deploy-2");
    expect(app).toHaveBeenCalledTimes(6);
  });

  it("older than MAX_AGE_MS: answered with at once, and rendered again behind the answer", async () => {
    let version = 1;
    const { app, send } = setup(() => page(`<html>v${version}</html>`));
    await send("/jobs");
    version = 2;
    const later = new Date(NOW.getTime() + MAX_AGE_MS);
    const old = await send("/jobs", { headers: { referer: "https://facebook.com/" } }, later);
    expect(await old.text()).toBe("<html>v1</html>");
    expect(old.headers.get("x-public-page")).toBe("stored");
    expect([...app.mock.calls[1]![0].headers.keys()].sort()).toEqual(["accept", "user-agent"]);
    expect(await (await send("/jobs", {}, later)).text()).toBe("<html>v2</html>");
    expect(app).toHaveBeenCalledTimes(2);
  });

  it("drops an old copy when its new render is a 404, an error page or a throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const broken of [
      () => page("gone", {}, 404),
      () => page('<template data-dgst="1"></template>'),
      (): Response => {
        throw new Error("down");
      },
    ]) {
      let now = () => page("<html>open</html>");
      const { objects, send } = setup(() => now());
      await send(`/jobs/${ROLE}`);
      now = broken;
      await send(`/jobs/${ROLE}`, {}, new Date(NOW.getTime() + MAX_AGE_MS));
      expect([...objects.keys()]).toEqual([]);
    }
    vi.restoreAllMocks();
  });

  it("the tick's visit renders the list, the embed and the listed job pages once, and again only after a change", async () => {
    const { app, warm, send } = setup((r) => page(new URL(r.url).pathname === "/jobs" ? `<a href="/jobs/${ROLE}">a</a><a href="/jobs/${ROLE}?source=x">b</a>` : "<html>job</html>"));
    await warm();
    const paths = () => app.mock.calls.map((c) => new URL(c[0].url).pathname);
    expect(paths()).toEqual(["/jobs", "/embed/jobs", `/jobs/${ROLE}`]);
    await warm();
    expect((await send(`/jobs/${ROLE}`)).headers.get("x-public-page")).toBe("stored");
    expect(app).toHaveBeenCalledTimes(3);
    await send("/roles/x", { method: "POST" });
    await warm();
    expect(app).toHaveBeenCalledTimes(7);
  });

  it("renews the version even when the app throws", async () => {
    const { objects, send } = setup(() => {
      throw new Error("boom");
    });
    await expect(send("/roles/x", { method: "POST" })).rejects.toThrow("boom");
    await vi.waitFor(() => expect(objects.has(PUBLIC_VERSION_KEY)).toBe(true));
  });

  it("goes stale when the post writer marks a change, and not for the session keep-alive", async () => {
    const { app, send, objects } = setup();
    await send("/api/auth/get-session", { method: "POST" });
    expect(objects.has(PUBLIC_VERSION_KEY)).toBe(false);
    await send("/jobs");
    const before = app.mock.calls.length;
    const { bucket } = { bucket: { put: async (k: string, v: unknown) => void objects.set(k, v as Uint8Array), get: async () => null, delete: async () => {} } };
    await markPublicPagesChanged(bucket);
    await send("/jobs");
    expect(app.mock.calls.length).toBe(before + 1);
  });

  it("stores nothing but a whole 200 page or image with no cookie", async () => {
    for (const answer of [
      () => page("gone", {}, 404),
      () => page("x", { "set-cookie": "a=b" }),
      () => page('<template data-dgst="1"></template>'),
      () => new Response("{}", { headers: { "content-type": "application/json" } }),
    ]) {
      const { objects, send } = setup(answer);
      await send(`/jobs/${ROLE}`);
      expect([...objects.keys()]).toEqual([]);
    }
  });

  it("goes to the app when the bucket fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken: R2BucketLike = { put: async () => { throw new Error("down"); }, get: async () => { throw new Error("down"); }, delete: async () => {} };
    const request = new Request("https://jobs.example.org/jobs", { headers: { accept: "text/html" } });
    const response = await withPublicPages(request, { DOCUMENTS: broken, CF_VERSION_METADATA: { id: "d" } }, { waitUntil: () => {} }, async (r) => page(r === request ? "app" : "copy"), NOW);
    expect(await response.text()).toBe("app");
    await expect(markPublicPagesChanged(broken, 0)).resolves.toBeUndefined();
    vi.restoreAllMocks();
  });
});
