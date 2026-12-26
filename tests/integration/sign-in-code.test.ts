import { eq, like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { session, user, verification } from "@/data/core/schema";
import { intakeAttempt } from "@/data/hiring/schema";
import { createAuth, getAuth } from "@/data/identity/auth";
import { askedAddress, CODE_INCOMPLETE, CODE_LIMITED, CODE_STOPPED, CODE_WRONG, signInWithCode } from "@/data/identity/sign-in";
import { CODE_TRIES, REFUSED_CODES_PER_ADDRESS, SIGN_IN_REQUEST_COOKIE, WRONG_CODES_PER_EMAIL } from "@/data/identity/sign-in-code";
import { getDb } from "@/data/platform/db";
import { setUserActive } from "@/data/access/users";
import { TEST_BASE_URL } from "./test-env";
import { actorFor, addUser, auditEvents, clearEmails, getSessionWith, linkFrom, openLink, postLinkRequest, readEmails, resetDatabase, sessionCookie } from "./helpers";

/** Story 19.21: the 6-digit code beside the emailed link. */
const EMAIL = "manager@example.org";
const NOBODY = "stranger@example.org";
const IP = "203.0.113.5";

const requestCookie = (response: Response) => response.headers.getSetCookie().find((c) => c.startsWith(`${SIGN_IN_REQUEST_COOKIE}=`)) ?? "";
const headersFor = (cookie: string, ip = IP) => new Headers({ cookie, "cf-connecting-ip": ip });
const codeIn = (email: { subject: string }) => email.subject.slice(0, 6);
const other = (code: string, by = 1) => String((Number(code) + by) % 1_000_000).padStart(6, "0");

/** Asks in a new browser, or the one holding `held`: its cookie, and the email's code and link (none for an address nobody has). */
async function ask(email = EMAIL, held = "") {
  await clearEmails();
  const response = await postLinkRequest(email, held);
  const [sent] = await readEmails();
  return { cookie: requestCookie(response).split(";")[0], code: sent ? codeIn(sent) : "000000", link: sent ? linkFrom(sent) : "" };
}

/** What the page says; null when signed in. */
async function type(cookie: string, code: string, ip?: string) {
  const result = await signInWithCode({ code }, headersFor(cookie, ip));
  return result.ok ? null : result.error.message;
}

const reasons = async () => (await auditEvents()).map((e) => [e.action, (e.details as { error?: string; reason?: string; method?: string }).error ?? (e.details as { reason?: string }).reason ?? (e.details as { method?: string }).method]);
const sessions = async () => (await getDb().select().from(session)).length;

describe("signing in with the emailed code", () => {
  let id: string;
  beforeEach(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await resetDatabase();
    id = (await addUser({ email: EMAIL, appRole: "admin" })).id;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("signs in the browser that asked, with the same session as the link, and says how in the log", async () => {
    const { cookie, code } = await ask();
    const { response, headers } = await getAuth().api.signInCode({ body: { code }, headers: headersFor(cookie), returnHeaders: true });
    expect(response).toEqual({ ok: true });
    const set = headers.getSetCookie();
    const kept = sessionCookie(new Response(null, { headers }))!;
    expect((await getSessionWith(kept)).body?.user.email).toBe(EMAIL);
    expect(set.find((c) => c.startsWith("better-auth.session_token="))).toMatch(/Max-Age=604800.*HttpOnly.*SameSite=Lax/i);
    // Nothing left to ask this browser for.
    expect(set.find((c) => c.startsWith(`${SIGN_IN_REQUEST_COOKIE}=`))).toMatch(/^sign_in_request=;.*Max-Age=0/);
    expect(await auditEvents()).toEqual([expect.objectContaining({ actorUserId: id, action: "sign_in.succeeded", recordId: id, details: { method: "code" } })]);
    const [row] = await getDb().select().from(session);
    expect(row.ipAddress).toBeNull();
    expect(await getDb().select().from(verification)).toHaveLength(0);
  });

  it("takes spaces and other marks out of what was pasted, and asks for all six digits without counting a try", async () => {
    const { cookie, code } = await ask();
    for (const short of ["", "12345", "1234567", null, 123456]) {
      expect(await signInWithCode({ code: short }, headersFor(cookie))).toMatchObject({ ok: false, error: { message: CODE_INCOMPLETE } });
    }
    expect(await auditEvents()).toHaveLength(0);
    expect(await type(cookie, ` ${code.slice(0, 3)} ${code.slice(3)}\n`)).toBeNull();
  });

  it("proves a new person's address, as the link does", async () => {
    await getDb().update(user).set({ emailVerified: false });
    const { cookie, code } = await ask();
    expect(await type(cookie, code)).toBeNull();
    expect((await getDb().select().from(user))[0].emailVerified).toBe(true);
  });

  it("says a wrong code is wrong, and the right one still works", async () => {
    const { cookie, code } = await ask();
    expect(await type(cookie, other(code))).toBe(CODE_WRONG);
    expect(await sessions()).toBe(0);
    expect(await type(cookie, code)).toBeNull();
    expect(await reasons()).toEqual([["sign_in.refused", "wrong_code"], ["sign_in.succeeded", "code"]]);
    expect((await auditEvents())[0]).toMatchObject({ actorUserId: null, recordId: id });
  });

  it("works once, and ends the link", async () => {
    const { cookie, code, link } = await ask();
    expect(await type(cookie, code)).toBeNull();
    expect(await type(cookie, code)).toBe(CODE_STOPPED);
    expect(sessionCookie(await openLink(link))).toBeNull();
    expect(await sessions()).toBe(1);
  });

  it("is ended by the link, also when that was opened on another device", async () => {
    const { cookie, code, link } = await ask();
    expect(sessionCookie(await openLink(link))).not.toBeNull();
    expect(await type(cookie, code)).toBe(CODE_STOPPED);
    expect(await reasons()).toEqual([["sign_in.succeeded", "magic_link"], ["sign_in.refused", "used_or_replaced"]]);
  });

  it("the link opened in the browser that asked clears its code field", async () => {
    const { cookie, link } = await ask();
    const opened = await getAuth().handler(new Request(link, { headers: { cookie }, redirect: "manual" }));
    expect(sessionCookie(opened)).not.toBeNull();
    expect(requestCookie(opened)).toMatch(/^sign_in_request=;.*Max-Age=0/);
  });

  it("lasts 15 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.parse("2026-12-14T15:00:00Z");
    vi.setSystemTime(start);
    const first = await ask();
    vi.setSystemTime(start + 16 * 60_000);
    expect(await type(first.cookie, first.code)).toBe(CODE_STOPPED);
    expect(await reasons()).toEqual([["sign_in.refused", "expired"]]);
    const second = await ask();
    vi.setSystemTime(start + 30 * 60_000);
    expect(await type(second.cookie, second.code)).toBeNull();
  });

  it("asking again in the same browser ends its earlier request, code and link", async () => {
    const first = await ask();
    const second = await ask("Manager@Example.ORG", first.cookie);
    expect(await getDb().select().from(verification)).toHaveLength(2);
    expect(await type(first.cookie, first.code)).toBe(CODE_STOPPED);
    expect(sessionCookie(await openLink(first.link))).toBeNull();
    // The old code does not work in the browser with the new request either.
    if (first.code !== second.code) expect(await type(second.cookie, first.code)).toBe(CODE_WRONG);
    expect(await type(second.cookie, second.code)).toBeNull();
  });

  it("requests from two browsers for one address each stand, with their own code and tries", async () => {
    const first = await ask();
    const second = await ask();
    for (let i = 1; i <= CODE_TRIES; i++) await type(second.cookie, other(second.code, i));
    expect(await type(second.cookie, second.code)).toBe(CODE_STOPPED);
    // Each code only in its own browser.
    if (first.code !== second.code) expect(await type(first.cookie, second.code)).toBe(CODE_WRONG);
    expect(await type(first.cookie, first.code)).toBeNull();
  });

  it("an earlier browser's link stands after another browser asks", async () => {
    const first = await ask();
    await ask();
    expect(sessionCookie(await openLink(first.link))).not.toBeNull();
  });

  it("requests from several browsers at the same moment all stand", async () => {
    await clearEmails();
    const answers = await Promise.all([postLinkRequest(EMAIL), postLinkRequest(EMAIL), postLinkRequest(EMAIL)]);
    expect(new Set(answers.map((a) => requestCookie(a).split(";")[0])).size).toBe(3);
    expect(await readEmails()).toHaveLength(3);
    expect(await getDb().select().from(verification)).toHaveLength(6);
  });

  it("a browser asking for a second address leaves the first one's link alone", async () => {
    await addUser({ email: "other@example.org" });
    const first = await ask();
    const second = await ask("other@example.org", first.cookie);
    expect(sessionCookie(await openLink(first.link))).not.toBeNull();
    // Nor does signing in as one person end the other's request.
    expect(await type(second.cookie, second.code)).toBeNull();
  });

  it.each(["code", "link"])("signing in by %s ends every other request for that address, codes and links", async (way) => {
    const [first, second, third] = [await ask(), await ask(), await ask()];
    if (way === "code") expect(await type(second.cookie, second.code)).toBeNull();
    else expect(sessionCookie(await openLink(second.link))).not.toBeNull();
    expect(await getDb().select().from(verification)).toHaveLength(0);
    for (const { cookie, code, link } of [first, third]) {
      expect(await type(cookie, code)).toBe(CODE_STOPPED);
      expect(sessionCookie(await openLink(link))).toBeNull();
    }
    expect(await sessions()).toBe(1);
    // A request made afterwards is a new one.
    const next = await ask();
    expect(await type(next.cookie, next.code)).toBeNull();
  });

  it("turning someone off ends all their requests and nobody else's, also after turning them on again", async () => {
    const theirs = await addUser({ email: "other@example.org" });
    const asked = [await ask("other@example.org"), await ask("other@example.org")];
    const mine = await ask();
    const [row] = await getDb().select().from(user).where(eq(user.id, id));
    expect(await setUserActive(actorFor(row), theirs.id, false)).toMatchObject({ ok: true });
    expect(await getDb().select().from(verification)).toHaveLength(2);
    expect(await setUserActive(actorFor(row), theirs.id, true)).toMatchObject({ ok: true });
    for (const { cookie, code, link } of asked) {
      expect(await type(cookie, code)).toBe(CODE_STOPPED);
      expect(sessionCookie(await openLink(link))).toBeNull();
    }
    expect(await sessions()).toBe(0);
    expect(await type(mine.cookie, mine.code)).toBeNull();
  });

  it("works only in the browser that asked, and someone who only knows the address uses up none of the tries", async () => {
    const { cookie, code } = await ask();
    const [, address] = cookie.split(".");
    const forged = `${SIGN_IN_REQUEST_COOKIE}=${"A".repeat(43)}.${address}`;
    for (let i = 0; i < CODE_TRIES + 1; i++) expect(await type(forged, code)).toBe(CODE_STOPPED);
    for (const none of ["", `${SIGN_IN_REQUEST_COOKIE}=`, `${SIGN_IN_REQUEST_COOKIE}=nonsense`]) expect(await type(none, code)).toBe(CODE_STOPPED);
    expect(new Set((await reasons()).map(([, r]) => r))).toEqual(new Set(["used_or_replaced", "no_request"]));
    expect(await type(cookie, code)).toBeNull();
  });

  it("someone else's code does not work", async () => {
    await addUser({ email: "other@example.org" });
    const theirs = await ask("other@example.org");
    const mine = await ask();
    if (theirs.code !== mine.code) expect(await type(mine.cookie, theirs.code)).toBe(CODE_WRONG);
    // Their own cookie with my address in it.
    const mixed = `${theirs.cookie.split(".")[0]}.${mine.cookie.split(".")[1]}`;
    expect(await type(mixed, mine.code)).toBe(CODE_STOPPED);
    expect(await type(mixed, theirs.code)).toBe(CODE_STOPPED);
  });

  it("ends after five wrong tries, also for the right code; the link still works", async () => {
    const { cookie, code, link } = await ask();
    const said = [];
    for (let i = 1; i <= CODE_TRIES; i++) said.push(await type(cookie, other(code, i)));
    expect(said).toEqual([...Array(CODE_TRIES - 1).fill(CODE_WRONG), CODE_STOPPED]);
    expect(await type(cookie, code)).toBe(CODE_STOPPED);
    expect(await sessions()).toBe(0);
    expect(sessionCookie(await openLink(link))).not.toBeNull();
  });

  it("counts tries that arrive together one by one", async () => {
    const { cookie, code } = await ask();
    const said = await Promise.all(Array.from({ length: 15 }, (_, i) => type(cookie, other(code, i + 1), `203.0.113.${i}`)));
    expect(said.filter((s) => s === CODE_WRONG)).toHaveLength(CODE_TRIES - 1);
    expect(said.filter((s) => s === CODE_STOPPED)).toHaveLength(15 - CODE_TRIES + 1);
    expect(await type(cookie, code)).toBe(CODE_STOPPED);
  });

  it("the right code sent several times at once signs in once", async () => {
    const { cookie, code } = await ask();
    const said = await Promise.all(Array.from({ length: 6 }, () => type(cookie, code)));
    expect(said.filter((s) => s === null)).toHaveLength(1);
    expect(await sessions()).toBe(1);
  });

  it("the code and the link at the same moment sign in once", async () => {
    for (let i = 0; i < 5; i++) {
      await getDb().delete(session);
      await getDb().delete(intakeAttempt);
      const { cookie, code, link } = await ask();
      await Promise.all([type(cookie, code), openLink(link)]);
      expect(await sessions()).toBe(1);
    }
  });

  it("counts the day's wrong codes over all open requests together", async () => {
    const open = [];
    for (let n = 0; n < 5; n++) open.push(await ask());
    // Four each: no code is used up by its own tries.
    for (const [n, { cookie, code }] of open.entries()) for (let i = 1; i < CODE_TRIES; i++) expect(await type(cookie, other(code, i), `203.0.113.${n}`)).toBe(CODE_WRONG);
    expect(open.length * (CODE_TRIES - 1)).toBe(WRONG_CODES_PER_EMAIL);
    for (const { cookie, code } of open) expect(await type(cookie, code, "203.0.113.99")).toBe(CODE_LIMITED);
    expect(await sessions()).toBe(0);
    expect(sessionCookie(await openLink(open[0].link))).not.toBeNull();
  });

  it("limits wrong codes per person over all their requests, and says to use the link", async () => {
    for (let n = 0; n < WRONG_CODES_PER_EMAIL / CODE_TRIES; n++) {
      const { cookie, code } = await ask();
      for (let i = 1; i <= CODE_TRIES; i++) await type(cookie, other(code, i), `203.0.113.${n}`);
    }
    const before = await auditEvents();
    const last = await ask();
    expect(await type(last.cookie, last.code, "203.0.113.99")).toBe(CODE_LIMITED);
    // Not recorded once over, so nobody can fill the log.
    expect(await auditEvents()).toEqual(before);
    expect(vi.mocked(console.warn).mock.calls).toContainEqual(["sign_in_code.rate_limited", { limit: "limit_email" }]);
    expect(sessionCookie(await openLink(last.link))).not.toBeNull();
    // A day later it is over.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 24 * 60 * 60_000 + 60_000 });
    const next = await ask();
    expect(await type(next.cookie, next.code)).toBeNull();
  });

  it("limits refused codes per network address, whoever's they are", async () => {
    for (let i = 0; i < REFUSED_CODES_PER_ADDRESS; i++) expect(await type("", "123456")).toBe(CODE_STOPPED);
    const { cookie, code } = await ask();
    expect(await type("", "123456")).toBe(CODE_LIMITED);
    expect(await type(cookie, code)).toBe(CODE_LIMITED);
    expect(await type(cookie, code, "203.0.113.6")).toBeNull();
    expect(await auditEvents()).toHaveLength(REFUSED_CODES_PER_ADDRESS + 1);
  });

  it("gives no session to someone turned off between asking and typing", async () => {
    const { cookie, code } = await ask();
    await getDb().update(user).set({ active: false }).where(eq(user.id, id));
    expect(await type(cookie, code)).toBe(CODE_STOPPED);
    expect(await sessions()).toBe(0);
    expect(await auditEvents()).toEqual([expect.objectContaining({ action: "sign_in.refused", recordId: id, details: { reason: "inactive_user" } })]);
  });

  it("an address nobody has, or someone turned off, gets the same answers, rows and cookie at every step", async () => {
    await addUser({ email: "former@example.org", active: false });
    const steps = async (email: string) => {
      await getDb().delete(intakeAttempt);
      const response = await postLinkRequest(email);
      const set = requestCookie(response);
      const cookie = set.split(";")[0];
      const [sent] = (await readEmails()).filter((e) => e.to === email).slice(-1);
      const wrong = sent ? other(codeIn(sent)) : "123456";
      const said = [];
      for (let i = 0; i < CODE_TRIES + 1; i++) said.push(await type(cookie, wrong));
      const rows = (await getDb().select().from(verification)).filter((r) => r.identifier.startsWith(`sign-in-code:${email}:`) || r.value.includes(email));
      return {
        status: response.status,
        body: await response.text(),
        // The token and the typed address are the only things that differ.
        attributes: set.slice(set.indexOf(";")),
        names: response.headers.getSetCookie().map((c) => c.split("=")[0]),
        tokenLength: cookie.split(".")[0].length,
        address: askedAddress(cookie.slice(cookie.indexOf("=") + 1)) === email,
        said,
        rows: rows.map((r) => r.identifier.split(":")[0]).sort(),
      };
    };
    const known = await steps(EMAIL);
    expect(known.said).toEqual([...Array(CODE_TRIES - 1).fill(CODE_WRONG), CODE_STOPPED, CODE_STOPPED]);
    expect(known.attributes).toMatch(/Max-Age=900.*HttpOnly.*SameSite=Lax/i);
    expect(await steps(NOBODY)).toEqual(known);
    expect(await steps("former@example.org")).toEqual(known);
    const unknown = (await auditEvents()).filter((e) => (e.details as { error?: string }).error === "wrong_code").map((e) => e.details);
    expect(unknown).toContainEqual({ reason: "code_refused", error: "wrong_code", email: "s***@example.org" });
  });

  it("keeps the code nowhere in clear: not in the tables, the cookie, the log or the answer", async () => {
    const logged = ["log", "info", "warn", "error"].map((m) => vi.spyOn(console, m as "log").mockImplementation(() => {}));
    await clearEmails();
    const response = await postLinkRequest(EMAIL);
    const code = codeIn((await readEmails())[0]);
    const cookie = requestCookie(response).split(";")[0];
    const token = cookie.slice(cookie.indexOf("=") + 1).split(".")[0];
    const stored = JSON.stringify([await getDb().select().from(verification), await getDb().select().from(intakeAttempt)]);
    const [row] = await getDb().select().from(verification).where(like(verification.identifier, "sign-in-code:%"));
    expect(JSON.parse(row.value)).toEqual({ code: expect.stringMatching(/^[0-9a-f]{64}$/), tries: 0, link: expect.stringMatching(/^magic-link:/) });
    expect(row.identifier).toMatch(/^sign-in-code:manager@example\.org:[0-9a-f]{64}$/);
    expect(stored).not.toContain(token);
    expect(cookie + (await response.text())).not.toContain(code);
    await type(cookie, other(code));
    await type(cookie, code);
    const rows = JSON.stringify((await auditEvents()).map((e) => e.details)) + JSON.stringify(logged.map((l) => l.mock.calls));
    for (const secret of [code, other(code), token]) expect(rows).not.toContain(secret);
  });

  it("makes six digits, zeros in front included", async () => {
    await getDb().delete(intakeAttempt);
    const { code } = await ask();
    expect(code).toMatch(/^\d{6}$/);
  });

  it("sets the cookie for https only on the real address", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://portal.example.org");
    const response = await createAuth(getDb()).handler(
      new Request("https://portal.example.org/api/auth/sign-in/magic-link", { method: "POST", headers: { "content-type": "application/json", origin: "https://portal.example.org" }, body: JSON.stringify({ email: EMAIL }) }),
    );
    expect(requestCookie(response)).toMatch(/; Secure/);
    vi.unstubAllEnvs();
    expect(TEST_BASE_URL).toMatch(/^http:/);
    expect(requestCookie(await postLinkRequest(EMAIL))).not.toMatch(/Secure/);
  });

  it("refuses when the check itself cannot run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { cookie, code } = await ask();
    vi.stubEnv("FILE_LINK_SECRET", "");
    expect(await type(cookie, code)).toMatch(/Try again/);
    vi.unstubAllEnvs();
    expect(await sessions()).toBe(0);
    expect(await type(cookie, code)).toBeNull();
  });
});
