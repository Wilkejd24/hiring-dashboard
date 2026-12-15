import { eq, inArray, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { application, legalHold, role } from "@/src/hiring/schema";
import {
  addRetentionPeriod,
  applicationRetentionRowsTx,
  dueApplicationsTx,
  effectivePurgeDate,
  heldApplicationIdsTx,
  PURGE_STARTS_ON,
  purgeDate,
  RETENTION_PERIOD,
  RETENTION_PERIOD_CONFIRMED,
  RETENTION_PERIOD_LABEL,
  retentionStart,
  retentionState,
  type RetentionInput,
} from "@/src/hiring/retention";
import { getDb } from "@/src/platform/db";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase } from "./helpers";

/** Story 6.6 (E06-REQ-01..05, 08, 15): the retention clock in TS, the same rule in SQL, and the due list. */

const d = (iso: string) => new Date(iso);
const base: RetentionInput = { origin: "added", outcome: "declined", decidedAt: d("2027-03-01T15:00:00Z"), roleStatus: "closed", roleClosedAt: d("2027-03-10T16:30:00Z") };

describe("retention clock (unit)", () => {
  it("E06-REQ-01, 02: one period of 1 year, flagged unconfirmed", () => {
    expect(RETENTION_PERIOD).toEqual({ years: 1 });
    expect(RETENTION_PERIOD_LABEL).toBe("1 year");
    expect(RETENTION_PERIOD_CONFIRMED).toBe(false);
    expect(PURGE_STARTS_ON.toISOString()).toBe("2027-02-01T00:00:00.000Z");
  });

  it("E06-REQ-03: role Closed or Filled → clock starts at the role's close date", () => {
    expect(retentionStart(base)).toEqual(d("2027-03-10T16:30:00Z"));
    expect(purgeDate(base)).toEqual(d("2028-03-10T16:30:00Z"));
    expect(effectivePurgeDate({ ...base, roleStatus: "filled", outcome: "hired" })).toEqual(d("2028-03-10T16:30:00Z"));
    expect(retentionState(base)).toEqual({ kind: "dated", purgeOn: d("2028-03-10T16:30:00Z") });
  });

  it("E06-REQ-05: reopened role (Open, closed_at cleared) → no purge date, kept while the role is open", () => {
    const reopened = { ...base, roleStatus: "open" as const, roleClosedAt: null };
    expect(retentionStart(reopened)).toBeNull();
    expect(effectivePurgeDate(reopened)).toBeNull();
    expect(retentionState(reopened)).toEqual({ kind: "role_open" });
    expect(retentionState({ ...base, roleStatus: "on_hold", roleClosedAt: null })).toEqual({ kind: "role_open" });
  });

  it("E06-REQ-04: imported with an outcome → clock starts at its decision date; floored at PURGE_STARTS_ON", () => {
    const imported = { ...base, origin: "imported" as const, decidedAt: d("2020-01-05T00:00:00Z"), roleStatus: "open" as const, roleClosedAt: null };
    expect(retentionStart(imported)).toEqual(d("2020-01-05T00:00:00Z"));
    expect(purgeDate(imported)).toEqual(d("2021-01-05T00:00:00Z"));
    expect(effectivePurgeDate(imported)).toEqual(PURGE_STARTS_ON);
    // A recent import decision is not floored.
    expect(effectivePurgeDate({ ...imported, decidedAt: d("2026-06-01T12:00:00Z") })).toEqual(d("2027-06-01T12:00:00Z"));
  });

  it("E06-REQ-05: no outcome → no purge date, whatever the role or origin", () => {
    for (const origin of ["added", "imported", "applied"] as const) {
      const live = { ...base, origin, outcome: null, decidedAt: null };
      expect(effectivePurgeDate(live)).toBeNull();
      expect(retentionState(live)).toEqual({ kind: "no_decision" });
    }
  });

  it("PURGE_STARTS_ON floor: a role closed long ago shows Feb 1, 2027", () => {
    expect(effectivePurgeDate({ ...base, roleClosedAt: d("2025-12-01T00:00:00Z") })).toEqual(PURGE_STARTS_ON);
  });

  it("Feb 29 + 1 year lands on Feb 28, as Postgres does", () => {
    expect(addRetentionPeriod(d("2028-02-29T10:00:00Z"))).toEqual(d("2029-02-28T10:00:00Z"));
  });
});

describe("retention clock (SQL agrees with TS)", () => {
  beforeEach(resetDatabase);

  async function seed() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const closedRole = await openRole(hm, "Organist");
    const openRoleRow = await openRole(hm, "Youth Pastor");
    const leapRole = await openRole(hm, "Custodian");
    const names = ["Ann", "Ben", "Cal", "Dee", "Eve", "Fay", "Gus"];
    const ids: Record<string, string> = {};
    for (const [i, n] of names.entries()) {
      const roleId = i < 3 ? closedRole.id : i < 6 ? openRoleRow.id : leapRole.id;
      ids[n] = await addCandidateOk(hm, roleId, { name: `${n} Test`, email: `${n.toLowerCase()}@example.org` });
    }
    const db = getDb();
    const decide = (id: string, decidedAt: Date, origin?: "imported") =>
      db.update(application).set({ outcome: "declined", outcomeReason: "Not a fit", decidedAt, ...(origin ? { origin } : {}) }).where(eq(application.id, id));
    // Closed role: Ann decided (dated from close), Ben no outcome, Cal imported decision 2020.
    await decide(ids.Ann, d("2027-01-02T10:00:00Z"));
    await decide(ids.Cal, d("2020-01-05T00:00:00Z"), "imported");
    await db.update(role).set({ status: "closed", closedAt: d("2027-03-10T16:30:00Z"), attachmentCount: 0 }).where(eq(role.id, closedRole.id));
    // Open role (as if reopened): Dee decided (no date), Eve imported recent decision, Fay no outcome.
    await decide(ids.Dee, d("2026-11-01T10:00:00Z"));
    await decide(ids.Eve, d("2026-06-01T12:00:00Z"), "imported");
    // Filled role closed on Feb 29: Gus hired.
    await db.update(application).set({ outcome: "hired", outcomeReason: "Great", decidedAt: d("2028-02-28T00:00:00Z") }).where(eq(application.id, ids.Gus));
    await db.update(role).set({ status: "filled", closedAt: d("2028-02-29T23:30:00Z"), attachmentCount: 1 }).where(eq(role.id, leapRole.id));
    return { hm, ids, closedRole, openRoleRow };
  }

  it("E06-REQ-03..05: effective purge dates from SQL equal the TS clock for every application", async () => {
    const { ids } = await seed();
    const rows = await getDb().transaction((tx) => applicationRetentionRowsTx(tx));
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row.purgeOn, row.id).toEqual(effectivePurgeDate(row));
    const byId = new Map(rows.map((r) => [r.id, r.purgeOn]));
    expect(byId.get(ids.Ann)).toEqual(d("2028-03-10T16:30:00Z"));
    expect(byId.get(ids.Ben)).toBeNull();
    expect(byId.get(ids.Cal)).toEqual(PURGE_STARTS_ON);
    expect(byId.get(ids.Dee)).toBeNull();
    expect(byId.get(ids.Eve)).toEqual(d("2027-06-01T12:00:00Z"));
    expect(byId.get(ids.Fay)).toBeNull();
    expect(byId.get(ids.Gus)).toEqual(d("2029-02-28T23:30:00Z"));
  });

  it("review: the SQL dates don't depend on the session time zone", async () => {
    await seed();
    for (const zone of ["America/Chicago", "Pacific/Kiritimati"]) {
      const rows = await getDb().transaction(async (tx) => {
        await tx.execute(sql.raw(`SET LOCAL TIME ZONE '${zone}'`));
        return applicationRetentionRowsTx(tx);
      });
      for (const row of rows) expect(row.purgeOn, `${zone} ${row.id}`).toEqual(effectivePurgeDate(row));
    }
  });

  it("E06-REQ-15: the due list holds unheld applications due within 30 days or past, soonest first", async () => {
    const { ids } = await seed();
    const due = (now: Date) => getDb().transaction((tx) => dueApplicationsTx(tx, now));
    // On Jan 10, 2027 only Cal (floored to Feb 1) is within 30 days.
    expect((await due(d("2027-01-10T00:00:00Z"))).map((r) => r.applicationId)).toEqual([ids.Cal]);
    expect(await due(d("2026-12-15T00:00:00Z"))).toEqual([]);
    // By Jun 1, 2027 Eve's date has come too; Cal is past and still listed.
    const later = await due(d("2027-05-15T00:00:00Z"));
    expect(later.map((r) => r.applicationId)).toEqual([ids.Cal, ids.Eve]);
    expect(later[0]).toMatchObject({ personName: "Cal Test", roleTitle: "Organist", purgeOn: PURGE_STARTS_ON });
  });

  it("E06-REQ-08: an active hold on the candidate or the role takes applications off the due list; a released hold does not", async () => {
    const { hm, ids, closedRole } = await seed();
    const db = getDb();
    const [cal] = await db.select().from(application).where(eq(application.id, ids.Cal));
    const now = d("2028-06-01T00:00:00Z");
    const dueIds = async () => (await db.transaction((tx) => dueApplicationsTx(tx, now))).map((r) => r.applicationId);
    expect(await dueIds()).toEqual([ids.Cal, ids.Eve, ids.Ann]);

    await db.insert(legalHold).values({ id: uuidv7(), personId: cal.personId, reason: "Claim", placedBy: hm.userId });
    expect(await dueIds()).toEqual([ids.Eve, ids.Ann]);
    const roleHold = uuidv7();
    await db.insert(legalHold).values({ id: roleHold, roleId: closedRole.id, reason: "Dispute", placedBy: hm.userId });
    expect(await dueIds()).toEqual([ids.Eve]);
    expect(await db.transaction((tx) => heldApplicationIdsTx(tx))).toEqual(new Set([ids.Ann, ids.Ben, ids.Cal]));
    expect(await db.transaction((tx) => heldApplicationIdsTx(tx, [ids.Cal, ids.Eve]))).toEqual(new Set([ids.Cal]));

    await db.update(legalHold).set({ releasedAt: new Date(), releasedBy: hm.userId }).where(inArray(legalHold.id, [roleHold]));
    expect(await dueIds()).toEqual([ids.Eve, ids.Ann]);
  });
});
