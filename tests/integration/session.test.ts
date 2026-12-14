import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { session } from "@/src/core/schema";
import { getAuth, SESSION_TTL_SECONDS } from "@/src/identity/auth";
import { handleAuthRequest } from "@/src/identity/auth-routes";
import { getDb } from "@/src/platform/db";
import { addUser, clearEmails, getSessionWith, resetDatabase, sessionCookie, signIn } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

const EMAIL = "manager@example.org";
const DAY = 24 * 60 * 60_000;

describe("sessions", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    await addUser({ email: EMAIL, name: "Hiring Manager", appRole: "admin" });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("Landing: the session carries the user's name and app role", async () => {
    const cookie = await signIn(EMAIL);
    const { body } = await getSessionWith(cookie);
    expect(body?.user).toMatchObject({ name: "Hiring Manager", email: EMAIL, appRole: "admin", active: true });
  });

  it("E01-REQ-05: sign out deletes the session row and the session stops working", async () => {
    const cookie = await signIn(EMAIL);
    expect(await getDb().select().from(session)).toHaveLength(1);
    const response = await handleAuthRequest(
      new Request(`${TEST_BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: { cookie, origin: TEST_BASE_URL, "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(200);
    expect(await getDb().select().from(session)).toHaveLength(0);
    expect((await getSessionWith(cookie)).body).toBeNull();
  });

  it("E01-REQ-06: a session idle for 7 days needs a new sign-in", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-14T15:00:00Z");
    vi.setSystemTime(start);
    const cookie = await signIn(EMAIL);

    vi.setSystemTime(new Date(start.getTime() + 7 * DAY - 60_000));
    // Read without sliding, so this check does not itself count as use.
    const almost = await getAuth().api.getSession({
      headers: new Headers({ cookie }),
      query: { disableRefresh: true },
    });
    expect(almost?.user.email).toBe(EMAIL);

    vi.setSystemTime(new Date(start.getTime() + 7 * DAY + 60_000));
    expect((await getSessionWith(cookie)).body).toBeNull();
  });

  it("E01-REQ-06: use keeps the session alive (sliding, at most hourly)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-14T15:00:00Z");
    vi.setSystemTime(start);
    const cookie = await signIn(EMAIL);
    const [created] = await getDb().select().from(session);
    expect(created.expiresAt.getTime()).toBe(start.getTime() + SESSION_TTL_SECONDS * 1000);

    // Within the hour: no write.
    vi.setSystemTime(new Date(start.getTime() + 30 * 60_000));
    await getSessionWith(cookie);
    expect((await getDb().select().from(session))[0].expiresAt.getTime()).toBe(created.expiresAt.getTime());

    // Day 5: used, so the expiry moves to day 12 and the cookie is refreshed.
    vi.setSystemTime(new Date(start.getTime() + 5 * DAY));
    const used = await getSessionWith(cookie);
    expect(used.body?.user.email).toBe(EMAIL);
    expect(sessionCookie(used.response)).not.toBeNull();

    vi.setSystemTime(new Date(start.getTime() + 11 * DAY));
    expect((await getSessionWith(cookie)).body?.user.email).toBe(EMAIL);
  });
});
