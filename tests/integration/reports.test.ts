import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { archiveCandidate } from "@/data/access/candidates";
import { recordHire } from "@/data/access/moves";
import { getReport } from "@/data/access/reports";
import { role } from "@/data/hiring/schema";
import { staysOf } from "@/data/hiring/reports";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, openRole, resetDatabase } from "./helpers";

/** Story 16.10: the reports page's counts. Made-up test data only. */

beforeEach(resetDatabase);

describe("stays in stages", () => {
  const at = (d: number) => new Date(Date.UTC(2026, 0, d));
  it("closes a stay at a move or an outcome, and reopening goes back to the last stage", () => {
    expect(
      staysOf([
        { kind: "added", stageId: "a", at: at(1) },
        { kind: "note_added", stageId: null, at: at(2) },
        { kind: "stage_changed", stageId: "b", at: at(3) },
        { kind: "declined", stageId: "declined", at: at(5) },
        { kind: "reopened", stageId: null, at: at(9) },
      ]),
    ).toEqual([
      { stageId: "a", from: at(1), to: at(3) },
      { stageId: "b", from: at(3), to: at(5) },
      { stageId: "b", from: at(9), to: null },
    ]);
  });
});

describe("the report", () => {
  it("counts sources, stages and time to fill, without names, within the filters", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
    const organ = await openRole(hm, "Organist");
    const youth = await openRole(hm, "Youth Pastor");
    const sam = await addCandidateOk(hm, organ.id, { name: "Sam Reed", source: "Referral" });
    await addCandidateOk(hm, organ.id, { name: "Kim Lee", source: "referral" });
    const gone = await addCandidateOk(hm, organ.id, { name: "Spam Sender", source: "Referral" });
    await addCandidateOk(hm, youth.id, { name: "Lou Park" });

    const first = await getReport(hm, {});
    const stageName = first.report.stages[0].name;
    expect(first.report.stages[0]).toMatchObject({ reached: 4, still: 4, averageDays: null });
    expect((await archiveCandidate(hm, gone)).ok).toBe(true);
    const hired = await recordHire(hm, sam, { reason: "Great fit", startDate: "2027-01-10" });
    expect(hired.ok).toBe(true);
    await getDb().update(role).set({ status: "filled", attachmentCount: 0, closedAt: new Date(Date.now() + 3 * 86_400_000) }).where(eq(role.id, organ.id));

    const { report } = await getReport(hm, { roleId: organ.id });
    expect(report.candidates).toBe(2);
    expect(report.sources).toEqual([{ source: "Referral", applicants: 2, interviewed: 0, hired: 1 }]);
    expect(report.stages[0]).toMatchObject({ name: stageName, reached: 2, still: 1, averageDays: 0 });
    expect(report.filled).toMatchObject([{ title: "Organist", days: 3 }]);
    expect(JSON.stringify(report)).not.toMatch(/Sam|Kim|Lou/);

    expect((await getReport(hm, { from: "2099-01-01", to: "nonsense" })).report).toMatchObject({ candidates: 0, sources: [], stages: [], filled: [] });
    await expect(getReport(chad, {})).rejects.toThrow();
  });

  it("leaves a limited role out for someone off its team", async () => {
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const organ = await openRole(hm, "Organist");
    await addCandidateOk(hm, organ.id, { name: "Sam Reed" });
    await getDb().update(role).set({ limitedToTeam: true }).where(eq(role.id, organ.id));
    expect((await getReport(hm, { roleId: organ.id })).report).toMatchObject({ candidates: 0, roles: [], earliest: null });
    expect((await getReport(admin, {})).report.candidates).toBe(1);
  });
});
