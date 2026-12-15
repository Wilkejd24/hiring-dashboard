import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { archiveCandidate, getApplication } from "@/src/access/candidates";
import { recordHire } from "@/src/access/moves";
import { changeStartDate, getHirePrep, getOnboardingSummary } from "@/src/access/onboarding";
import { placeLegalHold } from "@/src/access/records";
import { changeRoleStatus } from "@/src/access/roles";
import { setSafeguardCheck } from "@/src/access/safeguards";
import { historyKinds } from "@/src/hiring/model";
import { startDateRange, START_DATE_DAYS_AFTER, START_DATE_DAYS_BEFORE, addDays, daysBetween } from "@/src/hiring/start-date";
import { churchDate } from "@/src/core/church-date";
import { application, applicationHistory, onboarding, role as roleTable } from "@/src/hiring/schema";
import { permissions } from "@/src/identity/permissions";
import { getDb } from "@/src/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Epic 8 story 8.1 (E08-REQ-01..09, 54..57): a clean Hired step. Synthetic people only. */

async function setup(flags: { worksWithMinors?: boolean } = {}) {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor", flags);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, role, sam };
}

const today = () => churchDate(new Date());
const ENUMS = new Set<string>([...historyKinds, ...permissions, "hired", "open"]);
const onboardingRow = async (applicationId: string) =>
  (await getDb().select().from(onboarding).where(eq(onboarding.applicationId, applicationId)))[0];

describe("Hired asks for a start date (story 8.1)", () => {
  beforeEach(resetDatabase);

  it("E08-REQ-01: Hired with no start date is refused, nothing changes", async () => {
    const { hm, sam } = await setup();
    const before = (await auditEvents()).length;
    for (const input of [{ reason: "Vote" }, { reason: "Vote", startDate: "" }, { reason: "Vote", startDate: "   " }]) {
      expect(await recordHire(hm, sam, input)).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { startDate: "Enter the start date." } } });
    }
    expect((await getDb().select().from(application).where(eq(application.id, sam)))[0].outcome).toBeNull();
    expect(await onboardingRow(sam)).toBeUndefined();
    expect((await auditEvents()).length).toBe(before);
  });

  it("E08-REQ-02: accepts today minus 30 days to today plus 365 days, refuses anything else or a made-up date", async () => {
    const { hm, role } = await setup();
    const edge = async (name: string, startDate: string) => {
      const id = await addCandidateOk(hm, role.id, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org` });
      return recordHire(hm, id, { reason: "Vote", startDate });
    };
    const refused = { ok: false, error: { code: "invalid_input", fields: { startDate: expect.any(String) } } };
    expect(await edge("Ann Early", addDays(today(), -START_DATE_DAYS_BEFORE - 1))).toMatchObject(refused);
    expect(await edge("Bob Late", addDays(today(), START_DATE_DAYS_AFTER + 1))).toMatchObject(refused);
    // The refusal rolls the whole hire back: no outcome, no onboarding row, no hired event.
    expect((await getDb().select().from(application).where(eq(application.outcome, "hired"))).length).toBe(0);
    expect((await getDb().select().from(onboarding)).length).toBe(0);
    expect((await auditEvents()).some((e) => e.action === "application.hired" && e.outcome === "allowed")).toBe(false);
    expect(await edge("Cy Fake", "2027-02-30")).toMatchObject(refused);
    expect(await edge("Di Text", "next Monday")).toMatchObject(refused);
    expect(await edge("Ed Oldest", addDays(today(), -START_DATE_DAYS_BEFORE))).toMatchObject({ ok: true });
    expect(await edge("Flo Latest", addDays(today(), START_DATE_DAYS_AFTER))).toMatchObject({ ok: true });
  });

  it("E08-REQ-01, 09: Hired saves the onboarding row, the start_date_set history and the event with the start date", async () => {
    const { hm, chad, sam } = await setup();
    expect(await recordHire(hm, sam, { reason: "Consistory vote", startDate: HIRE_START })).toMatchObject({ ok: true, data: { outcome: "hired" } });
    expect(await onboardingRow(sam)).toMatchObject({ startDate: HIRE_START, status: "not_started" });
    const history = (await getApplication(chad, sam))!.history;
    expect(history.map((h) => [h.kind, h.from, h.to])).toContainEqual(["start_date_set", null, HIRE_START]);
    const hired = (await auditEvents()).find((e) => e.action === "application.hired")!;
    expect(hired.details).toMatchObject({ outcome: "hired", startDate: HIRE_START });
    expect(nonIdDetails(hired.details as Record<string, unknown>, ENUMS)).toEqual([]);
    expect(await getOnboardingSummary(chad, sam)).toEqual({ startDate: HIRE_START, status: "not_started" });
  });

  it("E08-REQ-03: the minors gate still refuses Hired, with its own message, even with a good start date", async () => {
    const { hm, sam } = await setup({ worksWithMinors: true });
    await setSafeguardCheck(hm, sam, { item: "background_check", state: "submitted" });
    const refused = await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    expect(refused).toMatchObject({ ok: false, error: { code: "safeguards_incomplete" } });
    expect(!refused.ok && refused.error.message).toBe("Finish the works-with-minors checklist before marking anyone hired. Still open: Background check.");
    expect(await onboardingRow(sam)).toBeUndefined();
    // The dialog shows the check first: the prep carries it.
    const prep = await getHirePrep(hm, sam);
    expect(prep).toMatchObject({ ok: true, data: { checklist: { complete: false, open: ["Background check"] } } });
    await setSafeguardCheck(hm, sam, { item: "background_check", state: "cleared" });
    expect(await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START })).toMatchObject({ ok: true });
  });

  it("E08-REQ-04, 05: the Hired step leaves the role's status alone; the Filled close-out stays its own step", async () => {
    const { hm, role, sam } = await setup();
    const other = await addCandidateOk(hm, role.id, { name: "Tia Brooks", email: "tia@example.org" });
    const prep = await getHirePrep(hm, sam);
    expect(prep).toMatchObject({ ok: true, data: { roleId: role.id, roleTitle: "Youth Pastor", roleStatus: "open", openCount: 2, checklist: null, priorHire: null } });
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    const [r] = await getDb().select().from(roleTable).where(eq(roleTable.id, role.id));
    expect(r.status).toBe("open");
    // The client then opens the existing close-out: one reason for the other open applications, the attachment count.
    expect(await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 2, declineReason: "Position filled." })).toMatchObject({ ok: true });
    const [done] = await getDb().select().from(application).where(eq(application.id, other));
    expect(done.outcome).toBe("declined");
    expect((await getDb().select().from(application).where(eq(application.id, sam)))[0].outcome).toBe("hired");
  });

  it("E08-REQ-06: a person already Hired for another role gets a warning naming it, and Hired is still allowed", async () => {
    const { hm, sam } = await setup();
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    const second = await openRole(hm, "Worship Leader");
    const again = await addCandidateOk(hm, second.id, { name: "Sam Rivera", email: "sam@example.org" });
    const prep = await getHirePrep(hm, again);
    expect(prep).toMatchObject({ ok: true, data: { priorHire: { roleTitle: "Youth Pastor", hiredOn: today() } } });
    expect(await recordHire(hm, again, { reason: "Second role", startDate: addDays(HIRE_START, 7) })).toMatchObject({ ok: true });
    expect(await getHirePrep(hm, sam)).toMatchObject({ ok: true, data: { priorHire: { roleTitle: "Worship Leader" } } });
  });

  it("E08-REQ-07, 09: a hiring manager moves the start date with a reason; history keeps old and new; the event holds ids and counts", async () => {
    const { hm, chad, sam } = await setup();
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    const later = addDays(HIRE_START, 7);
    expect(await changeStartDate(hm, sam, { startDate: later, reason: "Needs a week to move" })).toMatchObject({ ok: true, data: { changed: true, startDate: later } });
    expect((await onboardingRow(sam)).startDate).toBe(later);
    const history = (await getApplication(chad, sam))!.history;
    expect(history.find((h) => h.kind === "start_date_changed")).toMatchObject({ from: HIRE_START, to: later, reason: "Needs a week to move" });
    const event = (await auditEvents()).find((e) => e.action === "onboarding.start_date_changed")!;
    expect(event.details).toEqual({ applicationId: sam, daysMoved: 7 });
    expect(daysBetween(HIRE_START, later)).toBe(7);

    // The same date records nothing; no reason or an out-of-range date is refused.
    const count = (await auditEvents()).length;
    expect(await changeStartDate(hm, sam, { startDate: later, reason: "Same" })).toMatchObject({ ok: true, data: { changed: false } });
    expect((await auditEvents()).length).toBe(count);
    expect(await changeStartDate(hm, sam, { startDate: HIRE_START, reason: " " })).toMatchObject({ ok: false, error: { fields: { reason: "Enter a reason." } } });
    expect(await changeStartDate(hm, sam, { startDate: addDays(today(), 400), reason: "Too far" })).toMatchObject({ ok: false, error: { fields: { startDate: expect.any(String) } } });
    expect((await onboardingRow(sam)).startDate).toBe(later);
  });

  it("E08-REQ-07: an interviewer cannot change it and the refusal is recorded; a not-hired application has none to change", async () => {
    const { hm, chad, sam, role } = await setup();
    const open = await addCandidateOk(hm, role.id, { name: "Una Open", email: "una@example.org" });
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    expect(await changeStartDate(chad, sam, { startDate: addDays(HIRE_START, 1), reason: "No" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await onboardingRow(sam)).startDate).toBe(HIRE_START);
    expect((await auditEvents()).some((e) => e.action === "onboarding.start_date_changed" && e.outcome === "refused")).toBe(true);
    expect(await changeStartDate(hm, open, { startDate: HIRE_START, reason: "Not hired" })).toMatchObject({ ok: false, error: { code: "not_hired" } });
  });

  it("E08-REQ-55, 56: an archived application offers no change; a legal hold and a Filled role do not block one", async () => {
    const { hm, role, sam } = await setup();
    const hired = await addCandidateOk(hm, role.id, { name: "Hal Hired", email: "hal@example.org" });
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    await recordHire(hm, hired, { reason: "Vote", startDate: HIRE_START });
    const personId = (await getApplication(hm, hired))!.person.id;
    expect(await placeLegalHold(hm, { scope: "person", targetId: personId, reason: "Dispute" })).toMatchObject({ ok: true });
    expect(await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0 })).toMatchObject({ ok: true });
    expect(await changeStartDate(hm, hired, { startDate: addDays(HIRE_START, 3), reason: "Held and filled" })).toMatchObject({ ok: true, data: { changed: true } });
    expect(await archiveCandidate(hm, sam)).toMatchObject({ ok: true });
    expect(await changeStartDate(hm, sam, { startDate: addDays(HIRE_START, 3), reason: "Archived" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await onboardingRow(sam)).startDate).toBe(HIRE_START);
  });

  it("E08-REQ-57: Hired still sends no message and writes no message row", async () => {
    const { hm, sam } = await setup();
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    const kinds = (await getDb().select({ kind: applicationHistory.kind }).from(applicationHistory).where(eq(applicationHistory.applicationId, sam))).map((r) => r.kind);
    expect(kinds).not.toContain("message_sent");
  });

  it("E08-REQ-56: Hired works on a Filled role, and the prep says so (no close-out offered)", async () => {
    const { hm, role, sam } = await setup();
    const late = await addCandidateOk(hm, role.id, { name: "Lee Late", email: "lee@example.org" });
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0, declineReason: "Position filled." });
    // Filled declines the other open applications; an imported-style late hire is not possible, so check the prep and the old hire.
    expect(await getHirePrep(hm, late)).toMatchObject({ ok: true, data: { roleStatus: "filled", openCount: 0 } });
    expect(await getOnboardingSummary(hm, sam)).toMatchObject({ startDate: HIRE_START });
  });

  it("E08-REQ-02: the range follows church time, not UTC (fixed clock)", () => {
    // 2027-01-05 03:00 UTC is still 2027-01-04 in Chicago.
    expect(startDateRange(new Date("2027-01-05T03:00:00Z"))).toEqual({ min: "2026-12-05", max: "2028-01-04" });
    expect(startDateRange(new Date("2027-01-05T12:00:00Z"))).toEqual({ min: "2026-12-06", max: "2028-01-05" });
  });

  it("E08-REQ-07: a hire from before start dates were asked for can be given one", async () => {
    const { hm, sam } = await setup();
    await recordHire(hm, sam, { reason: "Vote", startDate: HIRE_START });
    await getDb().delete(applicationHistory).where(eq(applicationHistory.kind, "start_date_set"));
    await getDb().delete(onboarding);
    expect(await changeStartDate(hm, sam, { startDate: addDays(HIRE_START, 2), reason: "Backfill" })).toMatchObject({ ok: true, data: { changed: true } });
    expect((await onboardingRow(sam)).startDate).toBe(addDays(HIRE_START, 2));
  });
});
