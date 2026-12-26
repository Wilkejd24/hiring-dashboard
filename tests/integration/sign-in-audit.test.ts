import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { session, user } from "@/data/core/schema";
import { requestSignInLink, SIGN_IN_CONFIRMATION } from "@/data/identity/sign-in";
import { maskEmail } from "@/data/core/mask";
import { getDb } from "@/data/platform/db";
import { addUser, auditEvents, clearEmails, getSessionWith, linkFrom, openLink, readEmails, resetDatabase, sessionCookie, ownerDb } from "./helpers";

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

  it("retro A11: an unknown address is recorded masked, never in full; same answer, no email", async () => {
    const result = await requestSignInLink({ email: "  Jane.Doe@Example.org " }, new Headers());
    expect(result).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
    expect(await readEmails()).toHaveLength(0);
    const events = await auditEvents();
    expect(events).toEqual([
      expect.objectContaining({
        actorUserId: null,
        action: "sign_in.refused",
        outcome: "refused",
        recordId: null,
        details: { reason: "unknown_or_inactive_email", email: "j***@example.org" },
      }),
    ]);
    expect(JSON.stringify(events).toLowerCase()).not.toContain("jane.doe");
  });

  it("retro A9: a deactivated user's link request is recorded on that user's record, with no actor and no address", async () => {
    const result = await requestSignInLink({ email: INACTIVE }, new Headers());
    expect(result).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
    expect(await readEmails()).toHaveLength(0);
    expect(await auditEvents()).toEqual([
      expect.objectContaining({
        actorUserId: null,
        action: "sign_in.refused",
        outcome: "refused",
        recordType: "user",
        recordId: inactiveId,
        details: { reason: "inactive_user" },
      }),
    ]);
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

  it("retro A8: a user deactivated after session.create.before passed loses the new session", async () => {
    const link = await linkFor(ACTIVE);
    // Test-only trigger: the row goes inactive as the session row is inserted,
    // i.e. after `before` read it as active.
    await ownerDb().execute(sql`
      CREATE FUNCTION test_deactivate_on_session() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN UPDATE "user" SET active = false WHERE id = NEW.user_id; RETURN NEW; END $$`);
    await ownerDb().execute(sql`
      CREATE TRIGGER test_deactivate_on_session BEFORE INSERT ON "session"
      FOR EACH ROW EXECUTE FUNCTION test_deactivate_on_session()`);
    try {
      const response = await openLink(link);
      const cookie = sessionCookie(response);
      if (cookie) expect((await getSessionWith(cookie)).body).toBeNull();
    } finally {
      await ownerDb().execute(sql`DROP TRIGGER test_deactivate_on_session ON "session"`);
      await ownerDb().execute(sql`DROP FUNCTION test_deactivate_on_session()`);
    }
    expect(await getDb().select().from(session)).toHaveLength(0);
    const events = await auditEvents();
    expect(events).toEqual([
      expect.objectContaining({
        actorUserId: activeId,
        action: "sign_in.refused",
        recordId: activeId,
        details: { reason: "inactive_user" },
      }),
    ]);
  });

  it("retro A8: a deactivation in flight while the link is opened leaves no session", async () => {
    const link = await linkFor(ACTIVE);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    // An admin's deactivation: row locked and changed, not yet committed.
    const deactivation = getDb().transaction(async (tx) => {
      await tx.select().from(user).where(eq(user.id, activeId)).for("update");
      await tx.update(user).set({ active: false }).where(eq(user.id, activeId));
      await tx.delete(session).where(eq(session.userId, activeId));
      locked();
      await gate;
    });
    await holding;
    const opening = openLink(link);
    await new Promise((r) => setTimeout(r, 300));
    release();
    await deactivation;
    await opening;
    expect(await getDb().select().from(session)).toHaveLength(0);
    const events = await auditEvents();
    expect(events.map((e) => [e.action, (e.details as { reason?: string }).reason])).toEqual([
      ["sign_in.refused", "inactive_user"],
    ]);
  });

  it("an audit write failure is logged and the sign-in answers are unchanged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const link = await linkFor(ACTIVE);
    await ownerDb().execute(sql`ALTER TABLE audit_event RENAME TO audit_event_off`);
    try {
      const unknown = await requestSignInLink({ email: "stranger@example.org" }, new Headers());
      expect(unknown).toEqual({ ok: true, data: { message: SIGN_IN_CONFIRMATION } });
      const response = await openLink(link);
      expect(response.status).toBe(302);
      expect(sessionCookie(response)).not.toBeNull();
      const reused = await openLink(link);
      expect(new URL(reused.headers.get("location")!).pathname).toBe("/sign-in");
    } finally {
      await ownerDb().execute(sql`ALTER TABLE audit_event_off RENAME TO audit_event`);
    }
    const failures = log.mock.calls.filter((c) => c[0] === "audit_event.write_failed");
    expect(failures.map((c) => (c[1] as { action: string }).action).sort()).toEqual([
      "sign_in.refused",
      "sign_in.refused",
      "sign_in.succeeded",
    ]);
  });
});

describe("retro A11 maskEmail", () => {
  it("keeps the first character of the local part and the full domain", () => {
    expect(maskEmail("  Jane.Doe@Example.org ")).toBe("j***@example.org");
    expect(maskEmail("a@b.co")).toBe("a***@b.co");
    expect(maskEmail("@example.org")).toBe("***@example.org");
    expect(maskEmail("weird@name@example.org")).toBe("w***@example.org");
    expect(maskEmail("not an email")).toBe("***");
    expect(maskEmail("")).toBe("***");
  });
});
