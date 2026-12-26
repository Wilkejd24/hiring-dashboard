// Which pages and form posts belong to which address.

import { readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { publicHref, splitAddresses, staffBaseUrl } from "@/data/core/addresses";
import { isSameOrigin } from "@/data/http/same-origin";
import { sideOf, STAFF_BROWSER_COOKIE, withOwnHost } from "@/data/http/staff-host";
import { JOBS, STAFF, ON, OFF, SESSION, ask, post, setUpFile } from "./staff-address-setup";

setUpFile();

describe("the two addresses", () => {
  it("are split only by a usable address of its own", () => {
    expect(splitAddresses(ON)).toEqual({ jobs: JOBS, staff: STAFF });
    expect(splitAddresses({ ...ON, STAFF_URL: ` ${STAFF}/ ` })).toEqual({ jobs: JOBS, staff: STAFF });
    for (const STAFF_URL of [undefined, "", "  ", "staff.example.org", "http://staff.example.org", JOBS, `${JOBS}/`]) {
      expect(splitAddresses({ BETTER_AUTH_URL: JOBS, STAFF_URL }), String(STAFF_URL)).toBeNull();
      expect(staffBaseUrl({ BETTER_AUTH_URL: `${JOBS}/`, STAFF_URL })).toBe(JOBS);
      expect(publicHref("/jobs", { BETTER_AUTH_URL: JOBS, STAFF_URL })).toBe("/jobs");
    }
    expect(splitAddresses({ STAFF_URL: STAFF })).toBeNull();
    expect(staffBaseUrl({})).toBeNull();
    expect(publicHref("/jobs", ON)).toBe(`${JOBS}/jobs`);
  });

  it("every page and route in app/ is on the side its folder says", () => {
    const files = readdirSync("app", { recursive: true, encoding: "utf8" }).filter((f) => /(^|[\\/])(page\.tsx|route\.tsx?)$/.test(f));
    expect(files.length).toBeGreaterThan(80);
    for (const file of files) {
      const parts = file.split(sep).slice(0, -1);
      const path = `/${parts.filter((p) => !p.startsWith("(")).join("/")}`;
      const top = parts[0];
      const side = path === "/" ? "home" : ["(apply)", "(embed)", "(review)", "r"].includes(top) ? "public" : ["files", "internal"].includes(top) ? "either" : "staff";
      expect(sideOf(path), join("app", file)).toBe(side);
    }
    expect(sideOf("/sitemap.xml")).toBe("public");
    // Not a file of the repository: a local build writes it (scripts/page-code.mjs), and only staff pages ask for it.
    const built = ["page-code.json"];
    for (const name of readdirSync("public")) if (name !== "_headers" && !built.includes(name)) expect(sideOf(`/${name}`), name).toBe("either");
    // Close to a public path, but staff's.
    for (const path of ["/my-calendar", "/my-tasks", "/reviews", "/receipts"]) expect(sideOf(path)).toBe("staff");
  });
});

describe("pages, by host", () => {
  const PAGES = ["/", "/today", "/sign-in", "/jobs", "/my/open/tok", "/files/tok", "/embed/jobs"];

  it("with STAFF_URL unset the app gets every page, on any host, as it was sent", async () => {
    for (const host of [JOBS, STAFF, "https://x.pages.dev"]) {
      for (const path of PAGES) {
        const request = new Request(`${host}${path}`, { headers: { cookie: SESSION, "x-forwarded-host": "evil.example" } });
        expect(withOwnHost(request, OFF)).toBe(request);
        const { response, app } = await ask(OFF, request.url, { headers: request.headers });
        expect(await response.text(), `${host}${path}`).toBe("app");
        expect(app?.headers.get("x-forwarded-host")).toBe("evil.example");
      }
    }
  });

  it("sends a staff page asked for on the jobs address to the staff address: 302, uncached, no referrer", async () => {
    for (const path of ["/today", "/roles/1/applications/2?tab=activity&note=3", "/sign-in", "/interviews/confirm/tok", "/my-calendar", "/api/auth/magic-link/verify?token=t&callbackURL=%2F"]) {
      const { response, app, to } = await ask(ON, `${JOBS}${path}`);
      expect([response.status, to, app]).toEqual([302, `${STAFF}${path}`, null]);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect((await ask(ON, `${STAFF}${path}`)).app).not.toBeNull();
    }
    expect((await ask(ON, `${JOBS}/today`, { method: "HEAD" })).to).toBe(`${STAFF}/today`);
  });

  it("sends a public page asked for on the staff address to the jobs address", async () => {
    for (const path of ["/jobs?source=website", "/jobs/1", "/my", "/my/open/tok", "/r", "/review/1", "/sitemap.xml", "/embed/jobs"]) {
      const { response, app, to } = await ask(ON, `${STAFF}${path}`);
      expect([response.status, to, app]).toEqual([302, `${JOBS}${path}`, null]);
      expect((await ask(ON, `${JOBS}${path}`)).app).not.toBeNull();
    }
  });

  it("frames the embedded list on the staff address only for that address's own preview", async () => {
    const frame = (site: string) => ask(ON, `${STAFF}/embed/jobs`, { headers: { "sec-fetch-dest": "iframe", "sec-fetch-site": site } });
    expect((await frame("same-origin")).app).not.toBeNull();
    expect((await frame("cross-site")).to).toBe(`${JOBS}/embed/jobs`);
  });

  it("answers document links and webhooks on both", async () => {
    for (const host of [JOBS, STAFF]) {
      expect((await ask(ON, `${host}/files/tok`)).app).not.toBeNull();
      expect((await ask(ON, `${host}/internal/email-events`, post())).app).not.toBeNull();
    }
    expect((await ask(ON, "https://x.workers.dev/internal/email-events", post())).app).not.toBeNull();
  });

  it("/ on the jobs address: the jobs for a visitor, the portal for a browser staff used, which is remembered", async () => {
    const visitor = await ask(ON, `${JOBS}/`, { headers: { cookie: "other=1; xappearance=2" } });
    expect(visitor.to).toBe(`${JOBS}/jobs`);
    expect(visitor.response.headers.has("set-cookie")).toBe(false);
    for (const cookie of [SESSION, "better-auth.session_token=x", "a=b; appearance=dark", `${STAFF_BROWSER_COOKIE}=1`]) {
      const { to, response } = await ask(ON, `${JOBS}/`, { headers: { cookie } });
      expect(to, cookie).toBe(`${STAFF}/`);
      const kept = response.headers.get("set-cookie")!;
      expect(kept).toContain(`${STAFF_BROWSER_COOKIE}=1; Path=/;`);
      expect(kept).toContain("HttpOnly; SameSite=Lax; Secure");
      expect(kept).not.toMatch(/domain/i);
    }
    expect((await ask(ON, `${STAFF}/`)).app).not.toBeNull();
  });

  it("a workers.dev page still goes to the jobs address first; a path starting with // stays put", async () => {
    expect((await ask(ON, "https://x.workers.dev/today")).to).toBe(`${JOBS}/today`);
    expect((await ask(ON, `${JOBS}//evil.example/x`)).to).toBeNull();
  });

  it("never sends anyone to a host the request names", async () => {
    const { app, to } = await ask(ON, "https://evil.example/today", { headers: { "x-forwarded-host": "staff.example.org" } });
    expect(to).toBeNull();
    expect(app?.headers.get("x-forwarded-host")).toBeNull();
    expect(app?.headers.get("host")).toBe("evil.example");
    expect((await ask(ON, `${JOBS}/today`, { headers: { "x-forwarded-host": "evil.example", host: "evil.example" } })).to).toBe(`${STAFF}/today`);
  });
});

describe("form posts, by host", () => {
  it("are accepted on both addresses, from a page of the same one", async () => {
    for (const host of [JOBS, STAFF]) {
      expect((await ask(ON, `${host}/roles`, post({ origin: host }))).app, host).not.toBeNull();
      expect((await ask(ON, `${host}/settings/calendar/connect`, post({ origin: "null" }))).app).not.toBeNull();
    }
    const body = await ask(ON, `${STAFF}/roles`, post({ origin: STAFF, "x-forwarded-host": "evil.example" }));
    expect(body.app?.headers.get("host")).toBe("staff.example.org");
    expect(body.app?.headers.has("x-forwarded-host")).toBe(false);
    expect(await body.app?.text()).toBe("x");
  });

  it("are refused from the other address, another site, or on a host that is not listed; with the setting off the app decides", async () => {
    const cases: [string, Record<string, string>][] = [
      [STAFF, { origin: JOBS }],
      [JOBS, { origin: STAFF }],
      [STAFF, { origin: "https://www.example.org" }],
      ["https://evil.example", { origin: "https://evil.example" }],
      ["https://evil.example", { origin: STAFF, "x-forwarded-host": "staff.example.org" }],
      ["https://x.pages.dev", {}],
    ];
    for (const [host, headers] of cases) {
      const { response, app } = await ask(ON, `${host}/roles`, post(headers));
      expect([response.status, app], JSON.stringify([host, headers])).toEqual([403, null]);
      expect((await ask(OFF, `${host}/roles`, post(headers))).app).not.toBeNull();
    }
  });

  it("isSameOrigin takes only the two addresses, each for itself", () => {
    const from = (host: string, origin: string, extra: Record<string, string> = {}) => new Request(`${host}/x`, { method: "POST", headers: { host: new URL(host).host, origin, ...extra } });
    vi.stubEnv("BETTER_AUTH_URL", JOBS);
    // Off: today's rule, the configured address from any host included.
    expect(isSameOrigin(from("https://other.example", "https://other.example"))).toBe(true);
    expect(isSameOrigin(from("https://internal.example", JOBS))).toBe(true);
    vi.stubEnv("STAFF_URL", STAFF);
    expect(isSameOrigin(from(JOBS, JOBS))).toBe(true);
    expect(isSameOrigin(from(STAFF, STAFF))).toBe(true);
    expect(isSameOrigin(from(STAFF, JOBS))).toBe(false);
    expect(isSameOrigin(from(JOBS, STAFF))).toBe(false);
    expect(isSameOrigin(from("https://other.example", "https://other.example"))).toBe(false);
    expect(isSameOrigin(from(STAFF, "https://evil.example", { "x-forwarded-host": "evil.example" }))).toBe(false);
    expect(isSameOrigin(from(STAFF, STAFF, { "sec-fetch-site": "same-site" }))).toBe(false);
  });
});
