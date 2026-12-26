import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getApplication } from "@/data/access/candidates";
import { getRecordsPage, getRoleHold, placeLegalHold, releaseLegalHold } from "@/data/access/records";
import { application, legalHold, role } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Story 6.6 (E06-REQ-06..10, 15, INV-1, INV-9): legal holds and the Records page through the data access layer. */

const REASON = "Former applicant's attorney sent a records request on Dec 1.";

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm, "Organist");
  const sam = await addCandidateOk(hm, r.id, { name: "Sam Rivera", email: "sam@example.org" });
  const [row] = await getDb().select().from(application).where(eq(application.id, sam));
  return { hm, admin, chad, role: r, sam, personId: row.personId };
}

const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

describe("legal holds", () => {
  beforeEach(resetDatabase);

  it("E06-REQ-07, 09: places and releases a candidate hold; who, when and reason kept; released row stays; events carry ids and scope only", async () => {
    const { hm, admin, personId } = await setup();
    const placed = await placeLegalHold(hm, { scope: "person", targetId: personId, reason: `  ${REASON}  ` });
    expect(placed).toMatchObject({ ok: true });
    if (!placed.ok) return;
    const [row] = await getDb().select().from(legalHold);
    expect(row).toMatchObject({ id: placed.data.holdId, personId, roleId: null, reason: REASON, placedBy: hm.userId, releasedAt: null, releasedBy: null });
    expect(row.placedAt).toBeInstanceOf(Date);

    const [placedEvent] = await events("legal_hold.placed");
    expect(placedEvent).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "legal_hold", recordId: row.id });
    expect(placedEvent.details).toEqual({ scope: "person", personId });

    expect(await releaseLegalHold(admin, row.id)).toMatchObject({ ok: true });
    const [released] = await getDb().select().from(legalHold);
    expect(released).toMatchObject({ id: row.id, reason: REASON, releasedBy: admin.userId });
    expect(released.releasedAt).toBeInstanceOf(Date);
    const [releasedEvent] = await events("legal_hold.released");
    expect(releasedEvent).toMatchObject({ outcome: "allowed", actorUserId: admin.userId, recordId: row.id, details: { scope: "person", personId } });

    // A second release finds nothing active and records nothing more.
    expect(await releaseLegalHold(admin, row.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await events("legal_hold.released")).toHaveLength(1);
    // The reason is never in the audit log.
    expect(JSON.stringify(await auditEvents())).not.toContain("attorney");
  });

  it("E06-REQ-07: a role hold covers its applications; one active hold per target; a new hold after release works", async () => {
    const { hm, role: r, sam } = await setup();
    const placed = await placeLegalHold(hm, { scope: "role", targetId: r.id, reason: "Dispute" });
    expect(placed).toMatchObject({ ok: true });
    expect(await placeLegalHold(hm, { scope: "role", targetId: r.id, reason: "Again" })).toMatchObject({
      ok: false,
      error: { code: "already_held", message: "This role is already on legal hold." },
    });
    expect((await getRoleHold(hm, r.id)).hold).toMatchObject({ scope: "role", roleId: r.id, roleTitle: "Organist", reason: "Dispute", placedByName: "Hana Manager" });
    const profile = (await getApplication(hm, sam))!;
    expect(profile.records.holds).toHaveLength(1);
    expect(profile.records.holds[0]).toMatchObject({ scope: "role", reason: "Dispute" });

    if (!placed.ok) return;
    expect(await releaseLegalHold(hm, placed.data.holdId)).toMatchObject({ ok: true });
    expect((await getRoleHold(hm, r.id)).hold).toBeNull();
    expect(await placeLegalHold(hm, { scope: "role", targetId: r.id, reason: "New dispute" })).toMatchObject({ ok: true });
    expect(await getDb().select().from(legalHold)).toHaveLength(2);
  });

  it("E06-REQ-10: a blank reason is refused naming the reason field; nothing is saved or recorded as allowed", async () => {
    const { hm, personId } = await setup();
    const result = await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "   " });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { reason: "Enter a reason for the hold." } } });
    expect(await placeLegalHold(hm, { scope: "person", targetId: personId })).toMatchObject({ ok: false, error: { fields: { reason: expect.any(String) } } });
    expect(await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "x".repeat(1001) })).toMatchObject({ ok: false, error: { fields: { reason: expect.any(String) } } });
    expect(await getDb().select().from(legalHold)).toHaveLength(0);
    expect(await events("legal_hold.placed")).toHaveLength(0);
  });

  it("an unknown candidate or role is not found", async () => {
    const { hm } = await setup();
    const missing = "01900000-0000-7000-8000-000000000000";
    expect(await placeLegalHold(hm, { scope: "person", targetId: missing, reason: "x" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await placeLegalHold(hm, { scope: "role", targetId: missing, reason: "x" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await getDb().select().from(legalHold)).toHaveLength(0);
  });

  it("INV-9: an interviewer is refused placing, releasing and the Records page; each refusal recorded", async () => {
    const { hm, chad, personId } = await setup();
    expect(await placeLegalHold(chad, { scope: "person", targetId: personId, reason: "x" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const placed = await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "Claim" });
    if (!placed.ok) throw new Error("place");
    expect(await releaseLegalHold(chad, placed.data.holdId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(getRecordsPage(chad)).rejects.toMatchObject({ code: "forbidden" });
    await expect(getRoleHold(chad, (await getDb().select().from(role))[0].id)).rejects.toMatchObject({ code: "forbidden" });

    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => e.action).sort()).toEqual(["legal_hold.listed", "legal_hold.placed", "legal_hold.released", "records.viewed"]);
    for (const e of refused) expect(e).toMatchObject({ actorUserId: chad.userId, details: { permission: "record.manage" } });
    expect((await getDb().select().from(legalHold))[0].releasedAt).toBeNull();
  });

  it("E06-REQ-06: the profile shows the hold reason only to record.manage users", async () => {
    const { hm, chad, sam, personId } = await setup();
    await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "Claim" });
    expect((await getApplication(hm, sam))!.records.holds[0].reason).toBe("Claim");
    const seen = (await getApplication(chad, sam))!.records;
    expect(seen.holds).toHaveLength(1);
    expect(seen.holds[0].reason).toBeNull();
    expect(seen.retention).toEqual({ kind: "no_decision" });
    const viewed = (await events("application.viewed")).at(-1)!;
    expect(viewed.details).toMatchObject({ onHold: true });
  });

  it("E06-REQ-02, 15: the Records page lists the period, active holds and the due list (held excluded); one records.viewed event with counts", async () => {
    const { hm, role: r, sam, personId } = await setup();
    const other = await addCandidateOk(hm, r.id, { name: "Kim Lee", email: "kim@example.org" });
    const db = getDb();
    for (const id of [sam, other]) {
      await db.update(application).set({ outcome: "declined", outcomeReason: "Position filled", decidedAt: new Date("2026-01-01T00:00:00Z") }).where(eq(application.id, id));
    }
    await db.update(role).set({ status: "closed", closedAt: new Date("2026-01-05T00:00:00Z"), attachmentCount: 0 }).where(eq(role.id, r.id));
    await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "Claim" });

    const page = await getRecordsPage(hm, new Date("2027-01-15T00:00:00Z"));
    expect(page.period).toEqual({ label: "1 year", confirmed: false, pendingNote: "pending confirmation by the church's employment lawyer" });
    expect(page.purgeStartsOn).toEqual(new Date("2027-02-01T00:00:00Z"));
    expect(page.holds).toHaveLength(1);
    expect(page.holds[0]).toMatchObject({ scope: "person", personName: "Sam Rivera", reason: "Claim", placedByName: "Hana Manager" });
    expect(page.due).toEqual([
      { applicationId: other, personName: "Kim Lee", roleId: r.id, roleTitle: "Organist", purgeOn: new Date("2027-02-01T00:00:00Z") },
    ]);
    const viewed = await events("records.viewed");
    expect(viewed).toHaveLength(1);
    expect(viewed[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "records", details: { activeHoldCount: 1, dueCount: 1 } });
    // Kim's profile shows the date; Sam's shows the hold.
    expect((await getApplication(hm, other))!.records).toMatchObject({ retention: { kind: "dated", purgeOn: new Date("2027-02-01T00:00:00Z") }, holds: [] });
  });
});
