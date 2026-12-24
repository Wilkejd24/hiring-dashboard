import { beforeEach, describe, expect, it, vi } from "vitest";
import { verification } from "@/src/core/schema";
import { intakeAttempt } from "@/src/hiring/schema";
import { requestSignInLink, SIGN_IN_CONFIRMATION } from "@/src/identity/sign-in";
import { maySendSignInLink, SIGN_IN_LIMIT_WINDOW_MS } from "@/src/identity/sign-in-limit";
import { getDb } from "@/src/platform/db";
import { addUser, auditEvents, clearEmails, linkFrom, openLink, postLinkRequest, readEmails, resetDatabase, sessionCookie } from "./helpers";

/** The sign-in form's limit, kept in the database: 5 an email and 20 an address in 15 minutes. */
const EMAIL = "admin@example.org";
const from = (ip: string) => new Headers({ "cf-connecting-ip": ip });
const ask = (email: string, ip = "203.0.113.5") => requestSignInLink({ email }, from(ip));
const ANSWER = { ok: true, data: { message: SIGN_IN_CONFIRMATION } };

describe("the sign-in link limit", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await resetDatabase();
    await clearEmails();
    await addUser({ email: EMAIL, appRole: "admin" });
  });

  it("sends five links for one email, then answers the same and does nothing; the newest link still works", async () => {
    for (let i = 0; i < 5; i++) expect(await ask(EMAIL, `203.0.113.${i}`)).toEqual(ANSWER);
    const sent = await readEmails();
    expect(sent).toHaveLength(5);
    const before = { events: await auditEvents(), tokens: (await getDb().select().from(verification)).length };
    expect(await ask(EMAIL.toUpperCase(), "203.0.113.99")).toEqual(ANSWER);
    expect(await readEmails()).toHaveLength(5);
    expect(await auditEvents()).toEqual(before.events);
    expect(await getDb().select().from(verification)).toHaveLength(before.tokens);
    expect(vi.mocked(console.warn).mock.calls).toEqual([["sign_in_link.rate_limited", { limit: "sign_in_email" }]]);
    // A new request ends the one before it (story 19.21).
    expect(sessionCookie(await openLink(linkFrom(sent[3])))).toBeNull();
    expect(sessionCookie(await openLink(linkFrom(sent[4])))).not.toBeNull();
  });

  it("counts an unknown address the same way, with no audit row once over", async () => {
    for (let i = 0; i < 5; i++) expect(await ask("nobody@example.org")).toEqual(ANSWER);
    const events = await auditEvents();
    expect(events).toHaveLength(5);
    expect(await ask("nobody@example.org")).toEqual(ANSWER);
    expect(await auditEvents()).toEqual(events);
  });

  it("allows twenty requests from one network address", async () => {
    for (let i = 0; i < 20; i++) await ask(`person${i}@example.org`);
    expect(await ask(EMAIL)).toEqual(ANSWER);
    expect(await readEmails()).toHaveLength(0);
    expect(await ask(EMAIL, "203.0.113.6")).toEqual(ANSWER);
    expect(await readEmails()).toHaveLength(1);
  });

  it("holds the /api/auth endpoint to the same count", async () => {
    for (let i = 0; i < 5; i++) await ask(EMAIL);
    expect((await postLinkRequest(EMAIL)).status).toBe(200);
    expect(await readEmails()).toHaveLength(5);
  });

  it("frees up once the window has passed, and stores no address in clear", async () => {
    const start = new Date("2026-12-23T12:00:00Z");
    const may = (ms: number) => maySendSignInLink(getDb(), EMAIL, from("203.0.113.5"), new Date(start.getTime() + ms));
    for (let i = 0; i < 5; i++) expect(await may(0)).toBe(true);
    expect(await may(SIGN_IN_LIMIT_WINDOW_MS)).toBe(false);
    expect(await may(SIGN_IN_LIMIT_WINDOW_MS + 1)).toBe(true);
    const stored = JSON.stringify(await getDb().select().from(intakeAttempt));
    expect(stored).not.toContain("example.org");
    expect(stored).not.toContain("203.0.113");
  });

  it("lets the sign-in through when the check itself fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("FILE_LINK_SECRET", "");
    expect(await ask(EMAIL)).toEqual(ANSWER);
    expect(await readEmails()).toHaveLength(1);
    expect(error.mock.calls[0]?.[0]).toBe("sign_in_link.limit_check_failed");
    vi.unstubAllEnvs();
  });
});
