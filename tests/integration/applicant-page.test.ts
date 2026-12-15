import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/route";
import { POST as linkAgainRoute, GET as linkAgainGet } from "@/app/(apply)/my/link-again/route";
import { GET as forgetRoute } from "@/app/(apply)/my/forget/route";
import { GET as openRoute } from "@/app/(apply)/my/open/[token]/route";
import {
  getApplicantPage,
  LINK_AGAIN_CONFIRMATION,
  linkAgainRefusals,
  LINK_EMAIL_SUBJECT,
  LINK_PERSONAL_NOTE,
  requestLinkAgain,
} from "@/src/access/applicant";
import { INTAKE_CONFIRMATION } from "@/src/access/public";
import { updateRolePublic } from "@/src/access/roles";
import { message } from "@/src/comms/schema";
import { linkStates, linkState } from "@/src/hiring/applicant-links";
import { applicantLink, application } from "@/src/hiring/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { setHumanCheckForTests } from "@/src/platform/captcha";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import nextConfig from "@/next.config";
import { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org" };
const RESUME_NAME = "Quillfeather resume.pdf";
const DAY = 24 * 60 * 60 * 1000;
const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

const ENUMS = new Set<string>([...linkStates, ...linkAgainRefusals, "public", "system", "applicant", "link_again", "acknowledgment", "applicant_link", "sending", "sent"]);

async function apply(roleId: string, fields: Record<string, string> = {}, ip = "203.0.113.7") {
  const form = new FormData();
  for (const [k, v] of Object.entries({ name: SAM.name, email: SAM.email, ...fields })) form.set(k, v);
  form.set("resume", new File([PDF as Uint8Array<ArrayBuffer>], RESUME_NAME));
  const encoded = new Request("http://x/", { method: "POST", body: form });
  const body = new Uint8Array(await encoded.arrayBuffer());
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: TEST_BASE_URL,
        "content-type": encoded.headers.get("content-type")!,
        "content-length": String(body.byteLength),
        "cf-connecting-ip": ip,
      },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: await response.json() };
}

async function linkAgainPost(body: unknown, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  if (headers["content-length"] === "") {
    // A request with no declared length.
    const response = await linkAgainRoute(
      new Request(`${TEST_BASE_URL}/my/link-again`, { method: "POST", headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "application/json" }, body: text }),
    );
    return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
  }
  const response = await linkAgainRoute(
    new Request(`${TEST_BASE_URL}/my/link-again`, {
      method: "POST",
      headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "application/json", "content-length": String(text.length), "cf-connecting-ip": "203.0.113.7", ...headers },
      body: text,
    }),
  );
  return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
}

async function open(token: string, ip = "203.0.113.7") {
  const response = await openRoute(new Request(`${TEST_BASE_URL}/my/open/${token}`, { headers: { "cf-connecting-ip": ip } }), {
    params: Promise.resolve({ token }),
  });
  return { status: response.status, location: response.headers.get("location"), cookie: response.headers.get("set-cookie"), cacheControl: response.headers.get("cache-control") };
}

describe("story 4.2: the applicant's own page", () => {
  let tasks: AfterResponseTask[];
  let logs: MockInstance[];
  const issuedTokens: string[] = [];

  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    setFileStoreForTests(memoryFileStore());
    setHumanCheckForTests(async () => "skipped");
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
    issuedTokens.length = 0;
  });

  afterEach(async () => {
    // E04-REQ-40: no token, email or name in logs, audit rows or stored messages.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    const audit = JSON.stringify(await auditEvents());
    const messages = JSON.stringify(await getDb().select().from(message));
    for (const secret of issuedTokens) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
      expect(messages).not.toContain(secret);
    }
    for (const secret of [SAM.email, SAM.name, "203.0.113.7"]) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }
    for (const l of logs) l.mockRestore();
    vi.unstubAllEnvs();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });

  async function runTasks() {
    const pending = tasks.splice(0);
    for (const t of pending) await t();
  }

  /** Every personal link emailed to `to` so far, newest last. */
  async function tokensTo(to: string): Promise<string[]> {
    const tokens = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
    for (const t of tokens) if (!issuedTokens.includes(t)) issuedTokens.push(t);
    return tokens;
  }

  async function setup() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const role = await openRole(hm, "Youth Pastor");
    expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    const [app] = await getDb().select().from(application).where(eq(application.roleId, role.id));
    // Story 4.5: the application's acknowledgment (with its own link) is sent; these tests start after it.
    await runTasks();
    expect(await tokensTo(SAM.email)).toHaveLength(1);
    await clearEmails();
    return { hm, role, applicationId: app.id };
  }

  async function freshToken(email = SAM.email): Promise<string> {
    expect(await requestLinkAgain({ email, honeypot: "", ip: "203.0.113.7" })).toEqual({ status: 200, body: { ok: true, message: LINK_AGAIN_CONFIRMATION } });
    await runTasks();
    return (await tokensTo(email)).at(-1)!;
  }

  async function decide(applicationId: string, daysAgo: number) {
    await getDb()
      .update(application)
      .set({ outcome: "declined", outcomeReason: "Not this time", decidedAt: new Date(Date.now() - daysAgo * DAY) })
      .where(eq(application.id, applicationId));
  }

  it("E04-REQ-17, 21: a working link sets the path-scoped cookie, redirects to /my, and the page shows that application's role, date and own documents", async () => {
    const { applicationId } = await setup();
    const token = await freshToken();
    const [email] = await readEmails();
    expect(email.subject).toBe(LINK_EMAIL_SUBJECT);
    expect(email.text).toContain("Youth Pastor");
    expect(email.text).toContain(`${TEST_BASE_URL}/my/open/${token}`);
    expect(email.text).toContain(LINK_PERSONAL_NOTE);

    const opened = await open(token);
    expect(opened.status).toBe(303);
    expect(opened.location).toBe("/my");
    expect(opened.cacheControl).toBe("private, no-store");
    expect(opened.cookie).toBe(`hd_applicant=${token}; HttpOnly; SameSite=Lax; Path=/my; Max-Age=2592000`);
    // Secure when the app's configured URL is https, whatever the request's own scheme.
    vi.stubEnv("BETTER_AUTH_URL", "https://hiring.example.org");
    expect((await open(token)).cookie).toBe(`hd_applicant=${token}; HttpOnly; Secure; SameSite=Lax; Path=/my; Max-Age=2592000`);
    vi.unstubAllEnvs();

    const page = await getApplicantPage(token, { ip: "203.0.113.7" });
    expect(page.state).toBe("ok");
    if (page.state !== "ok") return;
    expect(Object.keys(page.view).sort()).toEqual(["applicationId", "closed", "documents", "roleTitle", "steps", "submittedAt"]);
    expect(page.view).toMatchObject({ roleTitle: "Youth Pastor", closed: false, documents: [{ name: RESUME_NAME }] });

    const [link] = await getDb().select().from(applicantLink);
    const viewed = (await auditEvents()).filter((e) => e.action === "applicant_page.viewed");
    expect(viewed).toHaveLength(1);
    expect(viewed[0]).toMatchObject({
      actorUserId: null,
      outcome: "allowed",
      recordId: applicationId,
      details: { applicationId, linkId: link.id, documentCount: 1, closed: false, stepCount: 0, actor: "applicant" },
    });
    // Opened twice within the hour: recorded once.
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.opened")).toHaveLength(1);
    // The token itself is never stored: only its hash.
    expect(link.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(link.tokenHash).not.toBe(token);

    // No cookie at all: nothing to show and nothing recorded.
    expect(await getApplicantPage(undefined, { ip: null })).toEqual({ state: "none" });
  });

  it("E04-REQ-18: link again does not end the old link; opening the new one does (rule replaced), with no cookie, to /my/expired", async () => {
    await setup();
    const first = await freshToken();
    const second = await freshToken();
    expect(second).not.toBe(first);
    // Asking again (anyone who knows the email can) cuts nobody off.
    expect(await getApplicantPage(first, { ip: null })).toMatchObject({ state: "ok" });
    // Opening the newest link ends every other one.
    expect((await open(second)).location).toBe("/my");
    const refused = await open(first);
    expect(refused).toMatchObject({ status: 303, location: "/my/expired", cookie: null });
    expect(await getApplicantPage(first, { ip: null })).toEqual({ state: "refused", rule: "replaced" });
    expect((await open(second)).location).toBe("/my");
    const rules = (await auditEvents()).filter((e) => e.action === "applicant_link.refused").map((e) => [e.outcome, e.details.rule, e.details.actor]);
    expect(rules).toEqual([
      ["refused", "replaced", "applicant"],
      ["refused", "replaced", "applicant"],
    ]);
    const opened = (await auditEvents()).filter((e) => e.action === "applicant_link.opened").map((e) => e.details.endedLinkCount);
    expect(opened).toEqual([2]); // the acknowledgment's link and the first; the second open of the same link within the hour is not recorded again
  });

  it("GET /my/forget removes the cookie and goes to /my/expired", async () => {
    const response = await forgetRoute();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/my/expired");
    expect(response.headers.get("set-cookie")).toBe("hd_applicant=; HttpOnly; SameSite=Lax; Path=/my; Max-Age=0");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("two /my loads within the hour record one applicant_page.viewed", async () => {
    await setup();
    const token = await freshToken();
    expect((await getApplicantPage(token, { ip: null })).state).toBe("ok");
    expect((await getApplicantPage(token, { ip: null })).state).toBe("ok");
    expect((await auditEvents()).filter((e) => e.action === "applicant_page.viewed")).toHaveLength(1);
    // An hour later it is recorded again.
    expect((await getApplicantPage(token, { ip: null, now: new Date(Date.now() + 61 * 60 * 1000) })).state).toBe("ok");
    expect((await auditEvents()).filter((e) => e.action === "applicant_page.viewed")).toHaveLength(2);
  });

  it("21 refused opens from one address write 20 refused rows; another address is still recorded", async () => {
    await setup();
    for (let i = 0; i < 21; i++) expect((await open("B".repeat(43), "198.51.100.20")).location).toBe("/my/expired");
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused")).toHaveLength(20);
    expect((await open("B".repeat(43), "198.51.100.21")).location).toBe("/my/expired");
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused")).toHaveLength(21);
  });

  it("E04-REQ-18: declined 31 days ago the link is refused (expired); at 29 days it still works and the page says closed", async () => {
    const { applicationId } = await setup();
    const token = await freshToken();
    await decide(applicationId, 29);
    const page = await getApplicantPage(token, { ip: null });
    expect(page).toMatchObject({ state: "ok", view: { closed: true } });
    await decide(applicationId, 31);
    expect(await open(token)).toMatchObject({ location: "/my/expired", cookie: null });
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused").map((e) => e.details.rule)).toEqual(["expired"]);
    // An expired application gets no new link from "link again".
    await clearEmails();
    await freshToken();
    expect(await readEmails()).toEqual([]);
  });

  it("linkState: 30 days after the decision is the last day the link works", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const decided = (days: number) => ({ replacedAt: null, outcome: "declined" as const, decidedAt: new Date(now.getTime() - days * DAY) });
    expect(linkState(null, now)).toBe("unknown");
    expect(linkState({ replacedAt: now, outcome: null, decidedAt: null }, now)).toBe("replaced");
    expect(linkState({ replacedAt: null, outcome: null, decidedAt: null }, now)).toBe("ok");
    expect(linkState(decided(30), now)).toBe("ok");
    expect(linkState({ ...decided(30), decidedAt: new Date(now.getTime() - 30 * DAY - 1) }, now)).toBe("expired");
  });

  it("E04-REQ-18: a random or malformed token is refused (unknown)", async () => {
    await setup();
    for (const token of ["A".repeat(43), "not-a-token", "%00"]) {
      expect(await open(token)).toMatchObject({ status: 303, location: "/my/expired", cookie: null });
    }
    const refused = (await auditEvents()).filter((e) => e.action === "applicant_link.refused");
    expect(refused.map((e) => [e.details.rule, e.recordId])).toEqual([
      ["unknown", null],
      ["unknown", null],
      ["unknown", null],
    ]);
  });

  it("E04-REQ-19: link again sends one new link per live application, ends the old ones, stores '[personal link]', and answers an unknown email the same", async () => {
    const { hm } = await setup();
    const other = await openRole(hm, "Organist");
    const otherApp = await addCandidateOk(hm, other.id, { name: "Sam Q", email: SAM.email.toUpperCase() });
    const old = await freshToken();

    await clearEmails();
    const known = await linkAgainPost({ email: ` ${SAM.email} `, website: "" });
    const unknown = await linkAgainPost({ email: "nobody@example.org", website: "" });
    expect(known).toEqual({ status: 200, body: { ok: true, message: LINK_AGAIN_CONFIRMATION }, cacheControl: "private, no-store" });
    expect(unknown).toEqual(known);
    await runTasks();
    const emails = await readEmails();
    expect(emails.map((e) => e.to.toLowerCase())).toEqual([SAM.email, SAM.email]);
    const roles = emails.map((e) => (e.text.includes("Organist") ? "Organist" : "Youth Pastor")).sort();
    expect(roles).toEqual(["Organist", "Youth Pastor"]);
    const tokens = await tokensTo(SAM.email);
    expect(tokens).toHaveLength(2);
    for (const t of tokens) expect((await open(t)).location).toBe("/my");
    for (const t of old ? [old] : []) expect((await open(t)).location).toBe("/my/expired");

    // Each token opens its own application only.
    const titles = [];
    for (const t of tokens) {
      const page = await getApplicantPage(t, { ip: null });
      if (page.state === "ok") titles.push(page.view.roleTitle);
    }
    expect(titles.sort()).toEqual(["Organist", "Youth Pastor"]);

    const stored = (await getDb().select().from(message)).filter((m) => m.kind !== "acknowledgment");
    expect(stored.length).toBeGreaterThanOrEqual(3);
    for (const m of stored) {
      expect(m.kind).toBe("applicant_link");
      expect(m.redacted).toBe(true);
      expect(m.body).toContain("/my/open/[personal link]");
    }
    expect(stored.some((m) => m.applicationId === otherApp)).toBe(true);

    const events = await auditEvents();
    expect(events.filter((e) => e.action === "applicant_link.requested").map((e) => e.details.applicationCount)).toEqual([2, 2, 0]);
    expect(events.filter((e) => e.action === "applicant_link.issued").map((e) => e.details.reason)).toEqual(["acknowledgment", "link_again", "link_again", "link_again", "link_again"]);
    for (const e of events.filter((ev) => ev.action.startsWith("applicant_") || ev.action.startsWith("message."))) expect(nonIdDetails(e.details, ENUMS), e.action).toEqual([]);
  });

  it("E04-REQ-19: the 4th request for one email in an hour and the 11th from one address send nothing and answer the same", async () => {
    await setup();
    for (let i = 0; i < 3; i++) await freshToken();
    expect(await tokensTo(SAM.email)).toHaveLength(3);
    await clearEmails();
    expect(await linkAgainPost({ email: SAM.email, website: "" }, { "cf-connecting-ip": "198.51.100.1" })).toMatchObject({ status: 200, body: { message: LINK_AGAIN_CONFIRMATION } });
    await runTasks();
    expect(await readEmails()).toEqual([]);

    // 7 more from 203.0.113.7 (10 in all), then the 11th is refused.
    for (let i = 0; i < 7; i++) expect((await linkAgainPost({ email: `someone${i}@example.org`, website: "" })).status).toBe(200);
    expect(await linkAgainPost({ email: "someone-else@example.org", website: "" })).toMatchObject({ status: 200, body: { message: LINK_AGAIN_CONFIRMATION } });
    // A honeypot answers the same and sends nothing.
    expect(await linkAgainPost({ email: SAM.email, website: "http://spam.example" }, { "cf-connecting-ip": "198.51.100.2" })).toMatchObject({ status: 200 });
    await runTasks();
    expect(await readEmails()).toEqual([]);
    const reasons = (await auditEvents()).filter((e) => e.action === "applicant_link.request_refused").map((e) => e.details.reason);
    expect(reasons).toEqual(["rate_email", "rate_ip", "honeypot"]);
  });

  it("link again: a bad address is 400, a cross-site POST 403, a GET 404; nothing sent", async () => {
    await setup();
    expect((await linkAgainPost({ email: "not an email", website: "" })).status).toBe(400);
    expect((await linkAgainPost({ email: SAM.email, website: "" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await linkAgainGet()).status).toBe(404);
    expect((await linkAgainPost({ email: SAM.email, website: "" }, { "content-length": "" })).status).toBe(411);
    expect((await linkAgainPost({ email: SAM.email, website: "" }, { "content-length": "abc" })).status).toBe(411);
    expect((await linkAgainPost({ email: `${"é".repeat(2100)}@example.org`, website: "" }, { "content-length": "100" })).status).toBe(413);
    await runTasks();
    expect(await readEmails()).toEqual([]);
  });

  it("without BETTER_AUTH_URL link again answers a known email like an unknown one and sends nothing", async () => {
    await setup();
    vi.stubEnv("BETTER_AUTH_URL", "");
    const known = await requestLinkAgain({ email: SAM.email, honeypot: "", ip: null });
    const unknown = await requestLinkAgain({ email: "nobody@example.org", honeypot: "", ip: null });
    expect(known).toEqual(unknown);
    expect(known.status).toBe(200);
    await runTasks();
    expect(await readEmails()).toEqual([]);
    expect(await getDb().select().from(applicantLink)).toHaveLength(1); // the acknowledgment's own
  });

  it("E04-REQ-20: the page is the link's application only, whatever else exists", async () => {
    const { hm } = await setup();
    const other = await openRole(hm, "Organist");
    await addCandidateOk(hm, other.id, { name: "Bea Other", email: "bea@example.org" });
    const sam = await freshToken();
    const page = await getApplicantPage(sam, { ip: null });
    expect(page).toMatchObject({ state: "ok", view: { roleTitle: "Youth Pastor", documents: [{ name: RESUME_NAME }] } });
    expect(JSON.stringify(page)).not.toMatch(/Organist|Bea|Hana|Applied|stage/i);
  });

  it("E04-REQ-21: /my and /my/* are private, no-store; every page stays noindex", async () => {
    const rules = await nextConfig.headers!();
    for (const source of ["/my", "/my/:path*"]) {
      expect(rules.find((r) => r.source === source)?.headers).toContainEqual({ key: "Cache-Control", value: "private, no-store" });
    }
    expect(rules.find((r) => r.source === "/:path*")?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
  });

  it("E04-REQ-10: a repeat application answers the same and gets the acknowledgment again with a fresh link (story 4.5) that opens the page", async () => {
    const { role, applicationId } = await setup();
    expect(await apply(role.id, {}, "198.51.100.3")).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    const [token] = await tokensTo(SAM.email);
    expect(token).toBeTruthy();
    expect((await open(token)).location).toBe("/my");
    const stored = await getDb().select().from(message);
    expect(stored.map((m) => m.kind)).toEqual(["acknowledgment", "acknowledgment"]);
    expect(stored[1]).toMatchObject({ applicationId, status: "sent", redacted: true });
    const issued = (await auditEvents()).filter((e) => e.action === "applicant_link.issued");
    expect(issued.map((e) => [e.details.reason, e.details.applicationId])).toEqual([
      ["acknowledgment", applicationId],
      ["acknowledgment", applicationId],
    ]);
  });

  it("E04-REQ-10: a repeat application declined 31 days ago answers the same and emails nothing", async () => {
    const { role, applicationId } = await setup();
    await decide(applicationId, 31);
    expect(await apply(role.id, {}, "198.51.100.3")).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    expect(await readEmails()).toEqual([]);
    // Only the first application's acknowledgment and its link.
    expect(await getDb().select().from(message)).toHaveLength(1);
    expect(await getDb().select().from(applicantLink)).toHaveLength(1);
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "application.apply_repeated")).toHaveLength(1);
    expect(events.filter((e) => e.action === "applicant_link.issued").map((e) => e.details.reason)).toEqual(["acknowledgment"]);
  });
});
