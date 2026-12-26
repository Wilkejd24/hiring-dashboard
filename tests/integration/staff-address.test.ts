import { readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as connectCalendar } from "@/app/(staff)/settings/calendar/connect/route";
import { publicOrigin } from "@/app/(staff)/settings/website/kit";
import { applicantLinkUrl } from "@/data/access/applicant";
import { sendAsks } from "@/data/access/interview-asks";
import { bookInterview, icalUidFor } from "@/data/access/interviews";
import { sendMentionEmails } from "@/data/access/mentions";
import { writeNote } from "@/data/access/notes";
import { publicHref, splitAddresses, staffBaseUrl } from "@/data/core/addresses";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { interviewLink } from "@/data/http/interview-link";
import { isSameOrigin } from "@/data/http/same-origin";
import { sideOf, STAFF_BROWSER_COOKIE, withOwnHost } from "@/data/http/staff-host";
import { createAuth } from "@/data/identity/auth";
import { handleAuthRequest } from "@/data/identity/auth-routes";
import { requestSignInLink } from "@/data/identity/sign-in";
import { getDb } from "@/data/platform/db";
import { redirectUri } from "@/data/platform/google-calendar/settings";
import worker from "@/worker";
import { actorFor, addCandidateOk, addUser, clearEmails, linkFrom, openRole, readEmails, resetDatabase } from "./helpers";
import openNext from "./stubs/open-next-worker";

/** Story 19.13: staff have their own address once `STAFF_URL` is set; until then nothing changes. */

const JOBS = "https://jobs.example.org";
const STAFF = "https://staff.example.org";
const ON = { BETTER_AUTH_URL: JOBS, STAFF_URL: STAFF };
const OFF = { BETTER_AUTH_URL: JOBS };
const SESSION = "__Secure-better-auth.session_token=x";

/** The Worker's answer, and the request the app got (null when it never ran). */
async function ask(env: object, url: string, init: RequestInit = {}) {
  const app = vi.spyOn(openNext, "fetch");
  app.mockClear();
  const response = await worker.fetch(new Request(url, init), env as CloudflareEnv, { waitUntil: () => {} });
  return { response, app: (app.mock.calls[0]?.[0] as Request | undefined) ?? null, to: response.headers.get("location") };
}
const post = (headers: Record<string, string> = {}): RequestInit => ({ method: "POST", headers, body: "x" });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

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

describe("sign-in", () => {
  const EMAIL = "manager@example.org";
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    await addUser({ email: EMAIL, name: "Mia Manager", appRole: "admin" });
    vi.stubEnv("BETTER_AUTH_URL", JOBS);
  });

  // A new instance each time: a deployed setting change starts a new Worker, while getAuth() keeps one per database client.
  const auth = () => createAuth(getDb());
  async function emailedLink() {
    await clearEmails();
    await requestSignInLink({ email: EMAIL }, new Headers(), auth());
    return linkFrom((await readEmails())[0]);
  }
  const open = async (link: string) => handleAuthRequest(new Request(link), auth());

  it("off: the link is on the jobs address, even when asked for on another host", async () => {
    const link = await emailedLink();
    expect(new URL(link).origin).toBe(JOBS);
    expect((await open(link)).headers.get("location")).toBe(`${JOBS}/`);
  });

  it("on: the link, the landing and the cookie are the staff address's alone", async () => {
    vi.stubEnv("STAFF_URL", STAFF);
    const link = await emailedLink();
    expect(new URL(link).origin).toBe(STAFF);
    const landed = await open(link);
    expect(landed.headers.get("location")).toBe(`${STAFF}/`);
    const cookie = landed.headers.getSetCookie().find((c) => c.startsWith("__Secure-better-auth.session_token="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).not.toMatch(/domain=/i);
  });

  it("a link sent before the switch works after it, and one sent after works once rolled back", async () => {
    const before = await emailedLink();
    vi.stubEnv("STAFF_URL", STAFF);
    const { to } = await ask(ON, before);
    expect(new URL(to!).origin).toBe(STAFF);
    const landed = await open(to!);
    expect(landed.headers.get("location")).toBe(`${STAFF}/`);
    expect(landed.headers.getSetCookie().join()).toContain("session_token=");

    const after = await emailedLink();
    vi.stubEnv("STAFF_URL", "");
    const back = await open(after);
    expect(back.headers.get("location")).toBe(`${JOBS}/`);
    expect(back.headers.getSetCookie().join()).toContain("session_token=");
  });

  it("the sign-in endpoints trust one origin: the jobs address until the switch, then the staff address only", async () => {
    // Better Auth does not check origins in a test environment, so this reads the list it would check them against.
    expect((await auth().$context).trustedOrigins).toEqual([JOBS]);
    vi.stubEnv("STAFF_URL", STAFF);
    expect((await auth().$context).trustedOrigins).toEqual([STAFF]);
  });
});

describe("links", () => {
  let tasks: AfterResponseTask[];
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    vi.stubEnv("BETTER_AUTH_URL", JOBS);
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
  });
  afterEach(() => setAfterResponseForTests(null));

  it.each([
    ["off", "", JOBS],
    ["on", STAFF, STAFF],
  ])("%s: staff's go to the staff address, applicants' and committees' to the jobs address", async (_name, setting, staff) => {
    vi.stubEnv("STAFF_URL", setting);
    expect(redirectUri()).toBe(`${staff}/settings/calendar/callback`);
    expect(applicantLinkUrl("tok")).toBe(`${JOBS}/my/open/tok`);
    expect(publicOrigin()).toBe(JOBS);
    expect(icalUidFor("1")).toBe("interview-1@jobs.example.org");

    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const pat = await addUser({ email: "pat@example.org", name: "Pat Panel", appRole: "interviewer" });
    const role = await openRole(hm, "Organist");
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    const textTo = async (to: string) => (await readEmails()).filter((m) => m.to === to).at(-1)!.text;

    const note = await writeNote(hm, sam, { body: "Ask @Pat Panel", mentions: [pat.id] });
    if (!note.ok) throw new Error("note");
    await sendMentionEmails(note.data.noteId, [pat.id]);
    expect(await textTo(pat.email)).toContain(`${staff}/roles/${role.id}/applications/${sam}?tab=activity`);
    expect(await textTo(pat.email)).toContain(`${staff}/alerts`);

    const at = new Date(Date.now() + 3 * 86_400_000);
    await sendAsks({
      interviewId: "0193a000-0000-7000-8000-0000000000aa", applicationId: sam, roleId: role.id, candidateName: "Sam Rivera", roleTitle: "Organist", typeName: null, title: "Interview",
      lengthMinutes: 30, startsAt: at, backupStartsAt: null, requestedAt: new Date(), recipients: [{ id: pat.id, name: pat.name, email: pat.email } as never], group: true, backupRound: false, inform: null,
    });
    const asked = await textTo(pat.email);
    for (const path of ["/interviews/confirm/", "/interviews/decline/", `/roles/${role.id}/applications/${sam}`]) expect(asked).toContain(`${staff}${path}`);

    // The invites sent by email: the candidate's link and the staff member's, from one booking.
    const start = new Date(Date.now() + 4 * 86_400_000);
    start.setUTCHours(19, 0, 0, 0);
    const booked = await bookInterview(hm, sam, { title: "Phone screen", startsAt: start.toISOString(), lengthMinutes: 60, placeKind: "in_person", place: "1 Example Street", note: "", interviewerIds: [hm.userId], mode: "ics", force: false });
    expect(booked.ok, JSON.stringify(booked)).toBe(true);
    for (const task of tasks.splice(0)) await task();
    expect(await textTo("sam@example.org")).toContain(`${JOBS}/my`);
    expect(await textTo("sam@example.org")).not.toContain(STAFF);
    expect(await textTo("hm@example.org")).toContain(`${staff}/roles/${role.id}/applications/${sam}`);
  });

  it("the one-click interview link asks for sign-in on the staff address once it is set, whatever host the request names", async () => {
    const landing = async () => (await interviewLink(new Request("https://other.example/interviews/confirm/tok"), "tok", "confirm")).headers.get("location");
    expect(await landing()).toBe("https://other.example/sign-in?next=%2Finterviews%2Fconfirm%2Ftok");
    vi.stubEnv("STAFF_URL", STAFF);
    expect(await landing()).toBe(`${STAFF}/sign-in?next=%2Finterviews%2Fconfirm%2Ftok`);
  });

  it("on: connecting a calendar is refused from a page of the jobs address", async () => {
    vi.stubEnv("STAFF_URL", STAFF);
    const from = (origin: string) => connectCalendar(new Request(`${STAFF}/settings/calendar/connect`, { method: "POST", headers: { host: "staff.example.org", origin } }));
    expect((await from(JOBS)).status).toBe(403);
    expect((await from(STAFF)).status).toBe(401); // this app's page, but nobody signed in
  });
});
