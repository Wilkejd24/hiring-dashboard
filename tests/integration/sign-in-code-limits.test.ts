// Wrong codes, their limits and what is stored.

import { eq, like } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { session, user, verification } from "@/data/core/schema";
import { intakeAttempt } from "@/data/hiring/schema";
import { createAuth } from "@/data/identity/auth";
import { askedAddress, CODE_LIMITED, CODE_STOPPED, CODE_WRONG } from "@/data/identity/sign-in";
import { CODE_TRIES, REFUSED_CODES_PER_ADDRESS, WRONG_CODES_PER_EMAIL } from "@/data/identity/sign-in-code";
import { getDb } from "@/data/platform/db";
import { TEST_BASE_URL } from "./test-env";
import { addUser, auditEvents, clearEmails, openLink, postLinkRequest, readEmails, sessionCookie } from "./helpers";
import { EMAIL, NOBODY, requestCookie, codeIn, other, ask, type, sessions, id, suiteHooks } from "./sign-in-code-setup";

describe("signing in with the emailed code", () => {
  suiteHooks();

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
