import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { ACCESS_LOG_LIMIT, listAccessLog } from "@/data/access/access-log";
import { recordAuditEvent } from "@/data/core/audit";
import { createUser, getUser, listUsers, updateUser } from "@/data/access/users";
import { getDb } from "@/data/platform/db";
import { accessFor, actorFor, addUser, auditEvents, resetDatabase } from "./helpers";

describe("E01-REQ-14 access log", () => {
  beforeEach(resetDatabase);

  async function scenario() {
    const adminRow = await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" });
    const admin = actorFor(adminRow);
    const created = await createUser(admin, { email: "ivy@example.org", name: "Ivy", access: accessFor("interviewer") });
    if (!created.ok) throw new Error("create failed");
    const ivyRow = { ...created.data };
    const ivy = actorFor(ivyRow);
    await expect(listUsers(ivy)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(listAccessLog(ivy)).rejects.toBeInstanceOf(AccessRefusedError);
    await updateUser(admin, ivyRow.id, { name: "Ivy", access: accessFor("hiring_manager") });
    await getUser(admin, ivyRow.id);
    return { admin, adminRow, ivy, ivyRow };
  }

  it("lists events newest first with the actor's name and email", async () => {
    const { admin } = await scenario();
    const entries = await listAccessLog(admin);
    expect(entries.map((e) => e.action)).toEqual([
      "user.viewed",
      "user.updated",
      "access_log.viewed",
      "user.listed",
      "user.created",
    ]);
    expect(entries[0].actor).toMatchObject({ name: "Ada Admin", email: "admin@example.org" });
    expect(entries[0].recordName).toBe("Ivy");
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i - 1].occurredAt.getTime()).toBeGreaterThanOrEqual(entries[i].occurredAt.getTime());
    }
  });

  it("records each view of the log, with its filter", async () => {
    const { admin, ivyRow } = await scenario();
    await listAccessLog(admin, { userId: ivyRow.id });
    const [last] = (await auditEvents()).slice(-1);
    expect(last).toMatchObject({
      actorUserId: admin.userId,
      action: "access_log.viewed",
      outcome: "allowed",
      details: { filter: { userId: ivyRow.id } },
    });
  });

  it("user filter = who did it: only the interviewer's events, refusals included", async () => {
    const { admin, ivyRow } = await scenario();
    const entries = await listAccessLog(admin, { userId: ivyRow.id });
    expect(entries.map((e) => [e.action, e.outcome])).toEqual([
      ["access_log.viewed", "refused"],
      ["user.listed", "refused"],
    ]);
    expect(entries.every((e) => e.actor?.id === ivyRow.id)).toBe(true);
  });

  it("record filter = what it was done to: changes made to the user", async () => {
    const { admin, ivyRow } = await scenario();
    const entries = await listAccessLog(admin, { recordId: ivyRow.id });
    expect(entries.map((e) => e.action)).toEqual(["user.viewed", "user.updated", "user.created"]);
  });

  it("both filters combine", async () => {
    const { admin, adminRow, ivyRow } = await scenario();
    const entries = await listAccessLog(admin, { userId: adminRow.id, recordId: ivyRow.id });
    expect(entries.map((e) => e.action)).toEqual(["user.viewed", "user.updated", "user.created"]);
    expect(await listAccessLog(admin, { userId: ivyRow.id, recordId: ivyRow.id })).toEqual([]);
  });

  it("a bad filter id gives an empty list, not a crash", async () => {
    const { admin } = await scenario();
    expect(await listAccessLog(admin, { userId: "not-a-uuid" })).toEqual([]);
    expect(await listAccessLog(admin, { recordId: "'; drop table audit_event; --" })).toEqual([]);
    expect(await listAccessLog(admin, { userId: "0193e0a0-0000-7000-8000-000000000000" })).toEqual([]);
  });

  it(`shows at most ${ACCESS_LOG_LIMIT} events`, async () => {
    const { admin } = await scenario();
    for (let i = 0; i < ACCESS_LOG_LIMIT + 5; i++) {
      await recordAuditEvent(getDb(), { actorUserId: null, action: "test.filled", outcome: "allowed", recordType: "test" });
    }
    const entries = await listAccessLog(admin);
    expect(entries).toHaveLength(ACCESS_LOG_LIMIT);
    expect(entries[0].action).toBe("test.filled");
  });

  it("hiring managers and interviewers are refused, and each refusal is recorded", async () => {
    await addUser({ email: "admin@example.org", appRole: "admin" });
    for (const appRole of ["hiring_manager", "interviewer"] as const) {
      const actor = actorFor(await addUser({ email: `${appRole}@example.org`, appRole }));
      await expect(listAccessLog(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listAccessLog(actor, { userId: actor.userId })).rejects.toBeInstanceOf(AccessRefusedError);
      const mine = (await auditEvents()).filter((e) => e.actorUserId === actor.userId);
      expect(mine.map((e) => [e.action, e.outcome])).toEqual([
        ["access_log.viewed", "refused"],
        ["access_log.viewed", "refused"],
      ]);
    }
  });
});
