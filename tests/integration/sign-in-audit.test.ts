import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { user } from "@/src/core/schema";
import { requestSignInLink, SIGN_IN_CONFIRMATION } from "@/src/identity/sign-in";
import { getDb } from "@/src/platform/db";
import { addUser, auditEvents, clearEmails, linkFrom, openLink, readEmails, resetDatabase, sessionCookie } from "./helpers";

const ACTIVE = "manager@example.org";
const INACTIVE = "former@example.org";

async function linkFor(email: string) {
  await clearEmails();
  await requestSignInLink({ email }, new Headers());
  return linkFrom((await readEmails())[0]);
}

describe("E01-REQ-17 sign-ins are recorded", () => {
  let activeId: string;
  let inactiveId: string;

  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    activeId = (await addUser({ email: ACTIVE, name: "Hiring Manager", appRole: "admin" })).id;
    inactiveId = (await addUser({ email: INACTIVE, name: "Former Staff", active: false })).id;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("a successful link sign-in records one sign_in.succeeded", async () => {
    const response = await openLink(await linkFor(ACTIVE));
    expect(sessionCookie(response)).not.toBeNull();
    expect(await auditEvents()).toEqual([
      expect.objectContaining({
        actorUserId: activeId,
        action: "sign_in.succeeded",
        outcome: "allowed",
        recordType: "user",
        recordId: activeId,
      }),
    ]);
  });

  it("requesting a link records nothing for a known active address", async () => {
    await requestSignInLink({ email: ACTIVE }, new Headers());
    expect(await auditEvents()).toHaveLength(0);
  });

  it("a link request for an unknown or inactive address records one sign_in.refused with the typed email", async () => {
    await requestSignInLink({ email: "  Stranger@Example.org " }, new Headers());
    await requestSignInLink({ email: INACTIVE }, new Headers());
    expect(await readEmails()).toHaveLength(0);
    const events = await auditEvents();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      actorUserId: null,
      action: "sign_in.refused",
      outcome: "refused",
      recordId: null,
      details: { reason: "unknown_or_inactive_email", email: "stranger@example.org" },
    });
    expect(events[1]).toMatchObject({ details: { reason: "unknown_or_inactive_email", email: INACTIVE } });
  });

  it("a reused link records one sign_in.refused (link_refused)", async () => {
    const link = await linkFor(ACTIVE);
    await openLink(link);
    const second = await openLink(link);
    expect(new URL(second.headers.get("location")!).pathname).toBe("/sign-in");
    const events = await auditEvents();
    expect(events.map((e) => [e.action, (e.details as { reason?: string }).reason ?? null])).toEqual([
      ["sign_in.succeeded", null],
      ["sign_in.refused", "link_refused"],
    ]);
  });

  it("an expired link records one sign_in.refused (link_refused)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = new Date("2026-12-14T15:00:00Z");
    vi.setSystemTime(start);
    const link = await linkFor(ACTIVE);
    vi.setSystemTime(new Date(start.getTime() + 16 * 60_000));
    const response = await openLink(link);
    expect(sessionCookie(response)).toBeNull();
    expect(await auditEvents()).toMatchObject([
      { action: "sign_in.refused", outcome: "refused", actorUserId: null, details: { reason: "link_refused" } },
    ]);
  });

  it("an inactive user opening an old link records exactly one sign_in.refused (inactive_user)", async () => {
    const link = await linkFor(ACTIVE);
    await getDb().update(user).set({ active: false }).where(eq(user.id, activeId));
    const response = await openLink(link);
    expect(sessionCookie(response)).toBeNull();
    expect(await auditEvents()).toEqual([
      expect.objectContaining({
        actorUserId: activeId,
        action: "sign_in.refused",
        outcome: "refused",
        recordId: activeId,
        details: { reason: "inactive_user" },
      }),
    ]);
    expect(inactiveId).toBeTruthy();
  });

  it("an audit write failure is logged and the sign-in answers are unchanged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const link = await linkFor(ACTIVE);
    await getDb().execute(sql`ALTER TABLE audit_event RENAME TO audit_event_off`);
    try {
      const unknown = await requestSignInLink({ email: "stranger@example.org" }, new Headers());
      expect(unknown).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
      const response = await openLink(link);
      expect(response.status).toBe(302);
      expect(sessionCookie(response)).not.toBeNull();
      const reused = await openLink(link);
      expect(new URL(reused.headers.get("location")!).pathname).toBe("/sign-in");
    } finally {
      await getDb().execute(sql`ALTER TABLE audit_event_off RENAME TO audit_event`);
    }
    const failures = log.mock.calls.filter((c) => c[0] === "audit_event.write_failed");
    expect(failures.map((c) => (c[1] as { action: string }).action).sort()).toEqual([
      "sign_in.refused",
      "sign_in.refused",
      "sign_in.succeeded",
    ]);
  });
});
