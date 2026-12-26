import { describe, expect, it, vi } from "vitest";
import openNext from "./stubs/open-next-worker";
import { oldAddressRedirect } from "@/data/http/old-address-redirect";
import worker from "@/worker";

const OLD = "https://app.example.workers.dev";
const NEW = "https://jobs.example.org";
const get = (url: string, method = "GET") => new Request(url, { method });

describe("oldAddressRedirect", () => {
  it.each(["GET", "HEAD"])("redirects %s to the same path and query, uncached and without a referrer", (method) => {
    const res = oldAddressRedirect(get(`${OLD}/my/open/tok?source=website&a=%26`, method), `${NEW}/`);
    expect(res?.status).toBe(302);
    expect(res?.headers.get("location")).toBe(`${NEW}/my/open/tok?source=website&a=%26`);
    expect(res?.headers.get("cache-control")).toBe("no-store");
    expect(res?.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("keeps a path that starts with // on the new host", () => {
    expect(oldAddressRedirect(get(`${OLD}//other.example/x`), NEW)?.headers.get("location")).toBe(`${NEW}//other.example/x`);
  });

  it("does nothing while the setting still names this host, or on a host outside workers.dev", () => {
    expect(oldAddressRedirect(get(`${OLD}/jobs`), OLD)).toBeNull();
    expect(oldAddressRedirect(get(`${NEW}/jobs`), OLD)).toBeNull();
    expect(oldAddressRedirect(get(`${NEW}/jobs`), NEW)).toBeNull();
  });

  it.each(["POST", "PUT", "DELETE", "OPTIONS"])("does not redirect %s", (method) => {
    expect(oldAddressRedirect(get(`${OLD}/jobs`, method), NEW)).toBeNull();
  });

  it("does not redirect /internal/", () => {
    expect(oldAddressRedirect(get(`${OLD}/internal/email-events`), NEW)).toBeNull();
  });

  it.each([undefined, "", "not a url", "http://jobs.example.org"])("does nothing when the setting is %j", (setting) => {
    expect(oldAddressRedirect(get(`${OLD}/jobs`), setting)).toBeNull();
  });

  it("is applied by the Worker entry from env, before the app", async () => {
    const app = vi.spyOn(openNext, "fetch");
    const res = await worker.fetch(get(`${OLD}/jobs?x=1`), { BETTER_AUTH_URL: NEW } as CloudflareEnv, {});
    expect(res.headers.get("location")).toBe(`${NEW}/jobs?x=1`);
    expect(app).not.toHaveBeenCalled();
    app.mockRestore();
  });
});
