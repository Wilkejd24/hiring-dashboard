import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, withAccess } from "@/src/access";
import { NotPermittedError } from "@/src/core/errors";
import { auditEvent } from "@/src/core/schema";
import { appRoles, can, permissions, ROLE_PERMISSIONS, type Permission } from "@/src/identity/permissions";
import { actorFor, addUser, auditEvents, resetDatabase } from "./helpers";

/** The approved table (Notes, 2026-12-13), written out in full. */
const EXPECTED: Record<(typeof appRoles)[number], Permission[]> = {
  admin: [
    "user.manage",
    "access_log.read",
    "record.export_all",
    "role.manage",
    "candidate.view",
    "candidate.manage",
    "document.manage",
    "note.write_own",
    "application.move",
    "rating.set",
    "candidate.search",
    "candidate.import",
    "writeup.manage",
    "share_link.manage",
    "message.send",
    "record.manage",
    "committee_feedback.manage",
    "vote.record",
    "candidate_step.manage",
    "candidate.archive",
    "candidate.delete",
    "document.erase",
    "onboarding.manage",
    "portal.manage",
    "receipts.use",
    "receipts.set_up",
    "receipts.move",
    "communications.view",
    "communications.manage",
    "communications.connect",
  ],
  hiring_manager: [
    "role.manage",
    "candidate.view",
    "candidate.manage",
    "document.manage",
    "note.write_own",
    "application.move",
    "rating.set",
    "candidate.search",
    "candidate.import",
    "writeup.manage",
    "share_link.manage",
    "message.send",
    "record.manage",
    "committee_feedback.manage",
    "vote.record",
    "candidate_step.manage",
    "candidate.archive",
    "onboarding.manage",
    "receipts.use",
    "communications.view",
  ],
  interviewer: ["candidate.view", "note.write_own", "candidate.search", "receipts.use", "communications.view"],
  // Story 19.1: every staff member can sign in, and sees nothing of hiring. Story 21.1: their own receipts.
  // Story 22.1: the communications plan, once it is open to them.
  staff: ["receipts.use", "communications.view"],
};

describe("role permissions", () => {
  for (const role of appRoles) {
    for (const permission of permissions) {
      const allowed = EXPECTED[role].includes(permission);
      it(`${role} ${allowed ? "may" : "may not"} ${permission}`, () => {
        expect(can(role, permission)).toBe(allowed);
      });
    }
  }

  it("admin has every hiring manager permission", () => {
    for (const p of ROLE_PERMISSIONS.hiring_manager) expect(can("admin", p)).toBe(true);
  });

  it("nobody without a role has any permission", () => {
    for (const p of permissions) expect(can(null, p)).toBe(false);
  });
});

describe("withAccess (AD-4, INV-1, INV-9)", () => {
  beforeEach(resetDatabase);

  it("refused: records a refused event and never runs the work", async () => {
    const interviewer = actorFor(await addUser({ email: "i@example.org", appRole: "interviewer" }));
    const run = vi.fn(async () => "data");
    await expect(
      withAccess(interviewer, { permission: "user.manage", action: "user.viewed", record: { type: "user", id: "abc" } }, run),
    ).rejects.toBeInstanceOf(AccessRefusedError);
    expect(run).not.toHaveBeenCalled();
    const events = await auditEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actorUserId: interviewer.userId,
      action: "user.viewed",
      outcome: "refused",
      recordType: "user",
      recordId: "abc",
    });
    expect(events[0].occurredAt).toBeInstanceOf(Date);
  });

  it("no actor: refused and recorded without an actor", async () => {
    await expect(
      withAccess(null, { permission: "user.manage", action: "user.listed", record: { type: "user" } }, async () => 1),
    ).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await auditEvents()).toMatchObject([{ actorUserId: null, outcome: "refused" }]);
  });

  it("allowed: runs the work and records an allowed event, record id from the result", async () => {
    const admin = actorFor(await addUser({ email: "a@example.org", appRole: "admin" }));
    const result = await withAccess(
      admin,
      {
        permission: "user.manage",
        action: "thing.created",
        record: { type: "thing", id: (r: { id: string }) => r.id },
        details: (r: { id: string }) => ({ made: r.id }),
      },
      async () => ({ id: "new-id" }),
    );
    expect(result).toEqual({ id: "new-id" });
    expect(await auditEvents()).toMatchObject([
      { actorUserId: admin.userId, action: "thing.created", outcome: "allowed", recordId: "new-id", details: { made: "new-id" } },
    ]);
  });

  it("a failing change keeps neither the change nor its event", async () => {
    const admin = actorFor(await addUser({ email: "a@example.org", appRole: "admin" }));
    await expect(
      withAccess(admin, { permission: "user.manage", action: "thing.created", record: { type: "thing" } }, async (tx) => {
        await tx.insert(auditEvent).values({
          id: "0193e0a0-0000-7000-8000-000000000001",
          actorUserId: admin.userId,
          action: "inner.write",
          outcome: "allowed",
          recordType: "thing",
        });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await auditEvents()).toHaveLength(0);
  });

  it("nothing found: no event", async () => {
    const admin = actorFor(await addUser({ email: "a@example.org", appRole: "admin" }));
    const result = await withAccess(admin, { permission: "user.manage", action: "user.viewed", record: { type: "user", id: "x" } }, async () => null);
    expect(result).toBeNull();
    expect(await auditEvents()).toHaveLength(0);
  });
  it("allowedAction: absent, the allowed event uses `action`; present, it uses the callback's name; refusals always use `action`", async () => {
    const admin = actorFor(await addUser({ email: "a@example.org", appRole: "admin" }));
    const interviewer = actorFor(await addUser({ email: "i@example.org", appRole: "interviewer" }));
    const request = (allowedAction?: (r: { corrected: boolean }) => string) => ({
      permission: "user.manage" as const,
      action: "thing.recorded",
      allowedAction,
      record: { type: "thing", id: "t1" },
    });

    await withAccess(admin, request(), async () => ({ corrected: true }));
    await withAccess(admin, request((r) => (r.corrected ? "thing.corrected" : "thing.recorded")), async () => ({ corrected: true }));
    await withAccess(admin, request((r) => (r.corrected ? "thing.corrected" : "thing.recorded")), async () => ({ corrected: false }));
    // Refused on the permission, and by a domain rule inside the transaction.
    await expect(withAccess(interviewer, request(() => "thing.corrected"), async () => ({ corrected: true }))).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(
      withAccess(admin, request(() => "thing.corrected"), async () => {
        throw new NotPermittedError("some_rule", "No.");
      }),
    ).rejects.toBeInstanceOf(AccessRefusedError);

    expect((await auditEvents()).map((e) => [e.action, e.outcome])).toEqual([
      ["thing.recorded", "allowed"],
      ["thing.corrected", "allowed"],
      ["thing.recorded", "allowed"],
      ["thing.recorded", "refused"],
      ["thing.recorded", "refused"],
    ]);
  });
});
