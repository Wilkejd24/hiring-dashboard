// Signing in with the emailed code.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { session, user, verification } from "@/data/core/schema";
import { getAuth } from "@/data/identity/auth";
import { CODE_INCOMPLETE, CODE_STOPPED, CODE_WRONG, signInWithCode } from "@/data/identity/sign-in";
import { CODE_TRIES, SIGN_IN_REQUEST_COOKIE } from "@/data/identity/sign-in-code";
import { getDb } from "@/data/platform/db";
import { setUserActive } from "@/data/access/users";
import { actorFor, addUser, auditEvents, clearEmails, getSessionWith, openLink, postLinkRequest, readEmails, sessionCookie } from "./helpers";
import { EMAIL, requestCookie, headersFor, other, ask, type, reasons, sessions, id, suiteHooks } from "./sign-in-code-setup";

describe("signing in with the emailed code", () => {
  suiteHooks();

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
});
