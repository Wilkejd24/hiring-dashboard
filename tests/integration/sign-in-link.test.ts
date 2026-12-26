import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { session, user, verification } from "@/data/core/schema";
import { requestSignInLink, SIGN_IN_CONFIRMATION } from "@/data/identity/sign-in";
import { getDb } from "@/data/platform/db";
import {
  addUser,
  clearEmails,
  linkFrom,
  openLink,
  postLinkRequest,
  readEmails,
  resetDatabase,
  sessionCookie,
} from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const ACTIVE = "manager@example.org";
const INACTIVE = "former@example.org";

describe("sign-in links", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    await addUser({ email: ACTIVE, name: "Hiring Manager", appRole: "admin" });
    await addUser({ email: INACTIVE, name: "Former Staff", active: false });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("E01-REQ-01: emails one one-time link to an active user's address", async () => {
    const result = await requestSignInLink({ email: ACTIVE }, new Headers());
    expect(result).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
    const emails = await readEmails();
    expect(emails).toHaveLength(1);
    expect(emails[0].to).toBe(ACTIVE);
    expect(linkFrom(emails[0])).toMatch(new RegExp(`^${TEST_BASE_URL}/api/auth/magic-link/verify\\?token=`));
    expect(emails[0].html).toContain("magic-link/verify");
  });

  it("matches the address without regard to case or spaces", async () => {
    await requestSignInLink({ email: "  Manager@Example.ORG " }, new Headers());
    expect((await readEmails()).map((e) => e.to)).toEqual([ACTIVE]);
  });

  it("E01-REQ-02/03: unknown and inactive addresses get the identical answer and no email", async () => {
    const known = await requestSignInLink({ email: ACTIVE }, new Headers());
    await clearEmails();
    const unknown = await requestSignInLink({ email: "stranger@example.org" }, new Headers());
    const inactive = await requestSignInLink({ email: INACTIVE }, new Headers());
    expect(unknown).toEqual(known);
    expect(inactive).toEqual(known);
    expect(await readEmails()).toHaveLength(0);

    // The HTTP endpoint answers identically too.
    const a = await postLinkRequest(ACTIVE);
    const b = await postLinkRequest("stranger@example.org");
    expect([a.status, await a.text()]).toEqual([b.status, await b.text()]);
  });

  it("reports only a malformed address", async () => {
    const result = await requestSignInLink({ email: "not an email" }, new Headers());
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_email" } });
    expect(await readEmails()).toHaveLength(0);
  });

  it("stores only a hash of the link token", async () => {
    await requestSignInLink({ email: ACTIVE }, new Headers());
    const token = new URL(linkFrom((await readEmails())[0])).searchParams.get("token")!;
    // The link's row, and the code's beside it (story 19.21).
    const rows = (await getDb().select().from(verification)).sort((a, b) => a.identifier.localeCompare(b.identifier));
    expect(rows.map((r) => r.identifier.split(":")[0])).toEqual(["magic-link", "sign-in-code"]);
    for (const row of rows) {
      expect(JSON.stringify(row)).not.toContain(token);
    }
    const hashed = createHash("sha256").update(token).digest("base64url");
    expect(rows[0].identifier).toBe(`magic-link:${hashed}`);
  });

  it("Landing: a fresh link signs the user in and lands on the staff home", async () => {
    await requestSignInLink({ email: ACTIVE }, new Headers());
    const response = await openLink(linkFrom((await readEmails())[0]));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${TEST_BASE_URL}/`);
    expect(sessionCookie(response)).not.toBeNull();
  });

  it("E01-REQ-04: a second use of the same link is refused with no new session", async () => {
    await requestSignInLink({ email: ACTIVE }, new Headers());
    const link = linkFrom((await readEmails())[0]);
    expect(sessionCookie(await openLink(link))).not.toBeNull();

    const second = await openLink(link);
    expect(second.status).toBe(302);
    const location = new URL(second.headers.get("location")!);
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("error")).toBeTruthy();
    expect(sessionCookie(second)).toBeNull();
    expect(await getDb().select().from(session)).toHaveLength(1);
  });

  it("E01-REQ-04: a link opened after 16 minutes is refused; one at 14 minutes works", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-14T15:00:00Z");
    vi.setSystemTime(start);
    await requestSignInLink({ email: ACTIVE }, new Headers());
    const late = linkFrom((await readEmails())[0]);
    await clearEmails();
    // Someone else's: a second one for the same address would end the first (story 19.21).
    await addUser({ email: "other@example.org" });
    await requestSignInLink({ email: "other@example.org" }, new Headers());
    const onTime = linkFrom((await readEmails())[0]);

    vi.setSystemTime(new Date(start.getTime() + 14 * 60_000));
    expect(sessionCookie(await openLink(onTime))).not.toBeNull();

    vi.setSystemTime(new Date(start.getTime() + 16 * 60_000));
    const refused = await openLink(late);
    expect(new URL(refused.headers.get("location")!).pathname).toBe("/sign-in");
    expect(new URL(refused.headers.get("location")!).searchParams.get("error")).toBeTruthy();
    expect(sessionCookie(refused)).toBeNull();
    expect(await getDb().select().from(session)).toHaveLength(1);
  });

  it("gives no session to a user switched off after the link was sent", async () => {
    await requestSignInLink({ email: ACTIVE }, new Headers());
    const link = linkFrom((await readEmails())[0]);
    await getDb().update(user).set({ active: false }).where(eq(user.email, ACTIVE));
    const response = await openLink(link);
    expect(sessionCookie(response)).toBeNull();
    expect(new URL(response.headers.get("location")!).pathname).toBe("/sign-in");
    expect(await getDb().select().from(session)).toHaveLength(0);
  });

  it("works on a different device: the link carries no tie to the requesting browser", async () => {
    // Request from "phone" (with its own cookies), open on "laptop" with none.
    await requestSignInLink({ email: ACTIVE }, new Headers({ cookie: "phone=1", "user-agent": "Phone" }));
    const link = linkFrom((await readEmails())[0]);
    const laptop = await openLink(link);
    expect(sessionCookie(laptop)).not.toBeNull();
  });
});
