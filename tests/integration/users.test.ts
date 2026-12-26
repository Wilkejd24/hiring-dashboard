// Adding users and changing their roles.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { session, user } from "@/data/core/schema";
import { requestSignInLink } from "@/data/identity/sign-in";
import { createUser, listUsers, setUserActive, updateUser } from "@/data/access/users";
import { getDb } from "@/data/platform/db";
import { accessFor, addUser, auditEvents, clearEmails, getSessionWith, readEmails, signIn } from "./helpers";
import { ADMIN, setup, suiteHooks } from "./users-setup";

describe("users and app roles", () => {
  suiteHooks();

  it("E01-REQ-08: admin adds an active interviewer; user.created names the admin and the new user", async () => {
    const { admin } = await setup();
    const result = await createUser(admin, { email: "  Test@Example.org ", access: accessFor("interviewer"), name: "Terry Test" });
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
    const result = await createUser(admin, { email: "jane.doe@example.org", access: accessFor("interviewer") });
    expect(result).toMatchObject({ ok: true, data: { name: "Jane Doe" } });
  });

  it("invalid email or role: field errors, nothing created, no event", async () => {
    const { admin } = await setup();
    const result = await createUser(admin, { email: "not an email", access: { ...accessFor("staff"), appRole: "owner" } });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    if (result.ok) return;
    expect(Object.keys(result.error.fields ?? {}).sort()).toEqual(["access", "email"]);
    expect(await getDb().select().from(user)).toHaveLength(1);
    expect(await auditEvents()).toHaveLength(0);
  });

  it("duplicate email (any case or spaces): refused naming the existing user; no row, no event", async () => {
    const { admin } = await setup();
    await addUser({ email: "taken@example.org", name: "Tina Taken", appRole: "interviewer" });
    const result = await createUser(admin, { email: " TAKEN@example.org ", access: accessFor("hiring_manager") });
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
      Array.from({ length: 4 }, () => createUser(admin, { email: "race@example.org", name: "Rae Race", access: accessFor("interviewer") })),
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

    const result = await updateUser(admin, row.id, { name: "Ivy", access: accessFor("hiring_manager") });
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

    const result = await updateUser(admin, row.id, { name: " Ivy ", access: accessFor("interviewer") });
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
});
