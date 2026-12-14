import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/src/access";
import { session, user } from "@/src/core/schema";
import { requestSignInLink } from "@/src/identity/sign-in";
import { createUser, getUser, listUsers, setUserActive, updateUser } from "@/src/access/users";
import { getDb } from "@/src/platform/db";
import { actorFor, addUser, auditEvents, clearEmails, getSessionWith, readEmails, resetDatabase, signIn } from "./helpers";

const ADMIN = "admin@example.org";

async function setup() {
  const adminRow = await addUser({ email: ADMIN, name: "Ada Admin", appRole: "admin" });
  return { adminRow, admin: actorFor(adminRow) };
}

describe("users and app roles", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
  });

  it("E01-REQ-08: admin adds an active interviewer; user.created names the admin and the new user", async () => {
    const { admin } = await setup();
    const result = await createUser(admin, { email: "  Test@Example.org ", appRole: "interviewer", name: "Terry Test" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ email: "test@example.org", name: "Terry Test", appRole: "interviewer", active: true });
    expect(result.data.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect((await listUsers(admin)).map((u) => u.email)).toContain("test@example.org");
    const created = (await auditEvents()).filter((e) => e.action === "user.created");
    expect(created).toEqual([
      expect.objectContaining({ actorUserId: admin.userId, outcome: "allowed", recordType: "user", recordId: result.data.id }),
    ]);
  });

  it("the name is optional and comes from the email address", async () => {
    const { admin } = await setup();
    const result = await createUser(admin, { email: "jane.doe@example.org", appRole: "interviewer" });
    expect(result).toMatchObject({ ok: true, data: { name: "Jane Doe" } });
  });

  it("invalid email or role: field errors, nothing created, no event", async () => {
    const { admin } = await setup();
    const result = await createUser(admin, { email: "not an email", appRole: "owner" });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    if (result.ok) return;
    expect(Object.keys(result.error.fields ?? {}).sort()).toEqual(["appRole", "email"]);
    expect(await getDb().select().from(user)).toHaveLength(1);
    expect(await auditEvents()).toHaveLength(0);
  });

  it("duplicate email (any case or spaces): refused naming the existing user; no row, no event", async () => {
    const { admin } = await setup();
    await addUser({ email: "taken@example.org", name: "Tina Taken", appRole: "interviewer" });
    const result = await createUser(admin, { email: " TAKEN@example.org ", appRole: "hiring_manager" });
    expect(result).toEqual({
      ok: false,
      error: {
        code: "duplicate_email",
        message: "That email address already belongs to Tina Taken.",
        fields: { email: "That email address already belongs to Tina Taken." },
      },
    });
    expect(await getDb().select().from(user)).toHaveLength(2);
    expect(await auditEvents()).toHaveLength(0);
  });

  it("a duplicate-email race gives the same answer", async () => {
    const { admin } = await setup();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => createUser(admin, { email: "race@example.org", name: "Rae Race", appRole: "interviewer" })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const r of results.filter((r) => !r.ok)) {
      expect(r).toMatchObject({ ok: false, error: { code: "duplicate_email", message: "That email address already belongs to Rae Race." } });
    }
    expect((await auditEvents()).filter((e) => e.action === "user.created")).toHaveLength(1);
  });

  it("E01-REQ-09: a role change applies on the user's next request, with from/to recorded", async () => {
    const { admin } = await setup();
    const row = await addUser({ email: "i@example.org", name: "Ivy", appRole: "interviewer" });
    const cookie = await signIn("i@example.org");
    expect((await getSessionWith(cookie)).body?.user.appRole).toBe("interviewer");

    const result = await updateUser(admin, row.id, { name: "Ivy", appRole: "hiring_manager" });
    expect(result).toMatchObject({ ok: true, data: { appRole: "hiring_manager" } });
    expect((await getSessionWith(cookie)).body?.user.appRole).toBe("hiring_manager");

    const [updated] = (await auditEvents()).filter((e) => e.action === "user.updated");
    expect(updated).toMatchObject({
      actorUserId: admin.userId,
      recordId: row.id,
      outcome: "allowed",
      details: { from: { appRole: "interviewer" }, to: { appRole: "hiring_manager" } },
    });
  });

  it("E01-REQ-09: deactivation deletes their sessions; the next request needs sign-in; reactivation is recorded", async () => {
    const { admin } = await setup();
    const row = await addUser({ email: "i@example.org", name: "Ivy", appRole: "interviewer" });
    const cookie = await signIn("i@example.org");
    expect(await getDb().select().from(session).where(eq(session.userId, row.id))).toHaveLength(1);

    expect(await setUserActive(admin, row.id, false)).toMatchObject({ ok: true, data: { active: false } });
    expect(await getDb().select().from(session).where(eq(session.userId, row.id))).toHaveLength(0);
    expect((await getSessionWith(cookie)).body).toBeNull();

    expect(await setUserActive(admin, row.id, true)).toMatchObject({ ok: true, data: { active: true } });
    const actions = (await auditEvents()).filter((e) => e.recordId === row.id && e.actorUserId === admin.userId).map((e) => e.action);
    expect(actions).toEqual(["user.deactivated", "user.reactivated"]);
  });

  it("saving the same name and app role changes nothing: no UPDATE, no event", async () => {
    const { admin } = await setup();
    const row = await addUser({ email: "i@example.org", name: "Ivy", appRole: "interviewer" });
    const [before] = await getDb().select().from(user).where(eq(user.id, row.id));

    const result = await updateUser(admin, row.id, { name: " Ivy ", appRole: "interviewer" });
    expect(result).toMatchObject({ ok: true, data: { id: row.id, name: "Ivy", appRole: "interviewer" } });
    const [after] = await getDb().select().from(user).where(eq(user.id, row.id));
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect((await auditEvents()).filter((e) => e.action === "user.updated")).toHaveLength(0);
  });

  it("activating an active user or deactivating an inactive one changes nothing: no event, sessions kept", async () => {
    const { admin } = await setup();
    const row = await addUser({ email: "i@example.org", name: "Ivy", appRole: "interviewer" });
    await signIn("i@example.org");

    expect(await setUserActive(admin, row.id, true)).toMatchObject({ ok: true, data: { id: row.id, active: true } });
    expect(await getDb().select().from(session).where(eq(session.userId, row.id))).toHaveLength(1);

    await setUserActive(admin, row.id, false);
    expect(await setUserActive(admin, row.id, false)).toMatchObject({ ok: true, data: { id: row.id, active: false } });
    const actions = (await auditEvents()).filter((e) => e.recordId === row.id && e.actorUserId === admin.userId).map((e) => e.action);
    expect(actions).toEqual(["user.deactivated"]);
  });

  it("a deactivated user's link request gets the same confirmation and no email", async () => {
    const { admin } = await setup();
    const row = await addUser({ email: "i@example.org", appRole: "interviewer" });
    await setUserActive(admin, row.id, false);
    const known = await requestSignInLink({ email: ADMIN }, new Headers());
    await clearEmails();
    const result = await requestSignInLink({ email: "i@example.org" }, new Headers());
    expect(result).toEqual(known);
    expect(await readEmails()).toHaveLength(0);
  });

  it("E01-REQ-10: the sole admin cannot demote or deactivate themself", async () => {
    const { admin, adminRow } = await setup();
    const before = await auditEvents();
    expect(await updateUser(admin, adminRow.id, { name: "Ada Admin", appRole: "hiring_manager" })).toMatchObject({
      ok: false,
      error: { code: "last_admin" },
    });
    expect(await setUserActive(admin, adminRow.id, false)).toMatchObject({ ok: false, error: { code: "last_admin" } });
    const [row] = await getDb().select().from(user).where(eq(user.id, adminRow.id));
    expect(row).toMatchObject({ appRole: "admin", active: true });
    expect(await auditEvents()).toHaveLength(before.length);
  });

  it("E01-REQ-10: with another active admin, demotion works; an inactive admin does not count", async () => {
    const { admin, adminRow } = await setup();
    await addUser({ email: "old@example.org", appRole: "admin", active: false });
    expect(await updateUser(admin, adminRow.id, { name: "Ada", appRole: "interviewer" })).toMatchObject({
      error: { code: "last_admin" },
    });
    await addUser({ email: "second@example.org", appRole: "admin" });
    expect(await updateUser(admin, adminRow.id, { name: "Ada", appRole: "interviewer" })).toMatchObject({ ok: true });
  });

  it("E01-REQ-10: concurrent demotions of the last two admins leave one admin", async () => {
    const a = await addUser({ email: "a@example.org", name: "A", appRole: "admin" });
    const b = await addUser({ email: "b@example.org", name: "B", appRole: "admin" });
    const results = await Promise.all([
      updateUser(actorFor(a), a.id, { name: "A", appRole: "interviewer" }),
      updateUser(actorFor(b), b.id, { name: "B", appRole: "interviewer" }),
      setUserActive(actorFor(a), b.id, false),
    ]);
    expect(results.some((r) => r.ok)).toBe(true);
    expect(results.some((r) => !r.ok && r.error.code === "last_admin")).toBe(true);
    const admins = (await getDb().select().from(user)).filter((u) => u.appRole === "admin" && u.active);
    expect(admins).toHaveLength(1);
  });

  it("E01-REQ-13: viewing a user records user.viewed; unknown or malformed ids are not found with no event", async () => {
    const { admin } = await setup();
    const row = await addUser({ email: "i@example.org", appRole: "interviewer" });
    expect(await getUser(admin, row.id)).toMatchObject({ id: row.id, email: "i@example.org" });
    expect(await getUser(admin, "0193e0a0-0000-7000-8000-000000000000")).toBeNull();
    expect(await getUser(admin, "nope")).toBeNull();
    const events = await auditEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorUserId: admin.userId, action: "user.viewed", outcome: "allowed", recordId: row.id });
  });

  it("E01-REQ-11/12: interviewer and hiring manager are refused every user function, each refusal recorded", async () => {
    const { adminRow } = await setup();
    for (const appRole of ["interviewer", "hiring_manager"] as const) {
      const actor = actorFor(await addUser({ email: `${appRole}@example.org`, appRole }));
      await expect(listUsers(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getUser(actor, adminRow.id)).rejects.toBeInstanceOf(AccessRefusedError);
      expect(await createUser(actor, { email: "x@example.org", appRole: "admin" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await createUser(actor, { email: "bad" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await updateUser(actor, actor.userId, { name: "Me", appRole: "admin" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await setUserActive(actor, adminRow.id, false)).toMatchObject({ ok: false, error: { code: "forbidden" } });

      const refused = (await auditEvents()).filter((e) => e.actorUserId === actor.userId);
      expect(refused.map((e) => [e.action, e.outcome])).toEqual([
        ["user.listed", "refused"],
        ["user.viewed", "refused"],
        ["user.created", "refused"],
        ["user.created", "refused"],
        ["user.updated", "refused"],
        ["user.deactivated", "refused"],
      ]);
      expect(refused[1].recordId).toBe(adminRow.id);
    }
    expect(await getDb().select().from(user)).toHaveLength(3);
    expect((await getDb().select().from(user).where(eq(user.id, adminRow.id)))[0].active).toBe(true);
  });

  it("a demoted admin is refused on their next request", async () => {
    const { admin, adminRow } = await setup();
    const other = await addUser({ email: "b@example.org", name: "B", appRole: "admin" });
    expect(await updateUser(admin, other.id, { name: "B", appRole: "interviewer" })).toMatchObject({ ok: true });
    // The actor is rebuilt from the user row on each request.
    const demoted = actorFor({ ...other, appRole: "interviewer" });
    await expect(listUsers(demoted)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(adminRow.appRole).toBe("admin");
  });
});
