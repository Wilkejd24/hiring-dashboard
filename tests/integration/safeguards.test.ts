import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getApplication } from "@/src/access/candidates";
import { confirmImport } from "@/src/access/import";
import { recordHire } from "@/src/access/moves";
import { updateRole } from "@/src/access/roles";
import { setSafeguardCheck } from "@/src/access/safeguards";
import { person } from "@/src/core/schema";
import { historyKinds } from "@/src/hiring/model";
import { safeguardItems, safeguardStates } from "@/src/hiring/safeguard-checklist";
import { application, safeguardCheck } from "@/src/hiring/schema";
import { permissions } from "@/src/identity/permissions";
import { getDb } from "@/src/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 6.5 (E06-REQ-24..27): the works-with-minors background check and the Hired gate. */

async function setup(flags: { worksWithMinors?: boolean } = { worksWithMinors: true }) {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm, "Youth Pastor", flags);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, admin, role, sam };
}

const HIRE = { reason: "Approved by the consistory.", startDate: HIRE_START };
const outcomeOf = async (id: string) => (await getDb().select({ o: application.outcome }).from(application).where(eq(application.id, id)))[0].o;
const ENUMS = new Set<string>([...safeguardItems, ...safeguardStates, ...historyKinds, ...permissions, "hired", "open"]);

describe("works-with-minors checklist (story 6.5)", () => {
  beforeEach(resetDatabase);

  it("E06-REQ-26: Hired is refused while the background check is not Cleared, naming the open item", async () => {
    const { hm, sam } = await setup();
    const before = (await auditEvents()).length;
    const refused = await recordHire(hm, sam, HIRE);
    expect(refused).toMatchObject({ ok: false, error: { code: "safeguards_incomplete" } });
    expect(!refused.ok && refused.error.message).toBe(
      "Finish the works-with-minors checklist before marking anyone hired. Still open: Background check.",
    );
    expect(await outcomeOf(sam)).toBeNull();
    expect((await auditEvents()).length).toBe(before);

    // Submitted and Not cleared are not enough either.
    for (const state of ["submitted", "not_cleared"]) {
      expect(await setSafeguardCheck(hm, sam, { item: "background_check", state })).toMatchObject({ ok: true, data: { changed: true } });
      expect(await recordHire(hm, sam, HIRE)).toMatchObject({ ok: false, error: { code: "safeguards_incomplete" } });
    }
    expect(await outcomeOf(sam)).toBeNull();
  });

  it("E06-REQ-24, 25, 27: the hiring manager clears the check: state, who and when, one event each, history; then Hired is allowed", async () => {
    const { hm, role, sam } = await setup();
    const fresh = (await getApplication(hm, sam))!.checklist!;
    expect(fresh).toMatchObject({ complete: false, open: ["Background check"] });
    expect(fresh.items).toEqual([
      { item: "background_check", label: "Background check", state: "not_started", stateLabel: "Not started", setAt: null, setByName: null },
    ]);

    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "submitted" })).toEqual({
      ok: true,
      data: { changed: true, item: "background_check", state: "submitted" },
    });
    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "cleared" })).toMatchObject({ ok: true });

    const profile = (await getApplication(hm, sam))!;
    expect(profile.checklist).toMatchObject({ complete: true, open: [] });
    expect(profile.checklist!.items[0]).toMatchObject({ state: "cleared", stateLabel: "Cleared", setByName: "Hana Manager" });
    expect(profile.checklist!.items[0].setAt).toBeInstanceOf(Date);
    expect(profile.history.slice(0, 2)).toMatchObject([
      { kind: "safeguard_check_updated", actorName: "Hana Manager", from: "Background check", to: "Cleared" },
      { kind: "safeguard_check_updated", from: "Background check", to: "Submitted" },
    ]);

    const events = (await auditEvents()).filter((e) => e.action === "safeguard_check.updated");
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ outcome: "allowed", recordType: "application", recordId: sam });
    expect(events[1].details).toEqual({ applicationId: sam, item: "background_check", state: "cleared" });
    for (const e of events) expect(nonIdDetails(e.details as Record<string, unknown>, ENUMS)).toEqual([]);

    // The same state records nothing.
    const count = (await auditEvents()).length;
    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "cleared" })).toMatchObject({ ok: true, data: { changed: false } });
    expect((await auditEvents()).length).toBe(count);

    // Only the state, the date and who: no other column exists (E06-REQ-27).
    const [row] = await getDb().select().from(safeguardCheck);
    expect(Object.keys(row).sort()).toEqual(["applicationId", "item", "setAt", "setBy", "state"]);

    expect(await recordHire(hm, sam, HIRE)).toMatchObject({ ok: true, data: { outcome: "hired" } });
    expect((await auditEvents()).filter((e) => e.action === "application.hired").at(-1)).toMatchObject({ outcome: "allowed", recordId: sam });
    expect(role.worksWithMinors).toBe(true);
  });

  it("E06-REQ-25: an interviewer sees the checklist but is refused a change, and the refusal is recorded; an admin may change it", async () => {
    const { chad, admin, sam } = await setup();
    expect((await getApplication(chad, sam))!.checklist).toMatchObject({ complete: false });
    expect(await setSafeguardCheck(chad, sam, { item: "background_check", state: "cleared" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    const refused = (await auditEvents()).filter((e) => e.action === "safeguard_check.updated");
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ outcome: "refused", actorUserId: chad.userId, recordId: sam, details: { permission: "candidate.manage" } });
    expect(await getDb().select().from(safeguardCheck)).toEqual([]);

    expect(await setSafeguardCheck(admin, sam, { item: "background_check", state: "cleared" })).toMatchObject({ ok: true });
  });

  it("E06-REQ-27: only a listed item and one of its states are accepted; the database refuses free text", async () => {
    const { hm, sam } = await setup();
    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "done" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", fields: { state: "Choose a state." } },
    });
    expect(await setSafeguardCheck(hm, sam, { item: "report", state: "cleared" })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    const [samRow] = await getDb().select().from(application);
    await expect(
      ownerDb().execute(
        sql`insert into safeguard_check (application_id, item, state, set_by) values (${samRow.id}, 'background_check', 'Report says: fine', ${hm.userId})`,
      ),
    ).rejects.toThrow();
    expect(await getDb().select().from(safeguardCheck)).toEqual([]);
  });

  it("a role that doesn't work with minors has no checklist and no gate; a change is refused", async () => {
    const { hm, sam } = await setup({ worksWithMinors: false });
    expect((await getApplication(hm, sam))!.checklist).toBeNull();
    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "cleared" })).toMatchObject({
      ok: false,
      error: { code: "not_works_with_minors" },
    });
    expect(await recordHire(hm, sam, HIRE)).toMatchObject({ ok: true });
  });

  it("turning the flag off lifts the gate and keeps the stored states", async () => {
    const { hm, role, sam } = await setup();
    await setSafeguardCheck(hm, sam, { item: "background_check", state: "submitted" });
    expect(await updateRole(hm, role.id, { title: role.title, ministerial: false, worksWithMinors: false })).toMatchObject({ ok: true });
    expect(await recordHire(hm, sam, HIRE)).toMatchObject({ ok: true });
    expect(await getDb().select({ state: safeguardCheck.state }).from(safeguardCheck)).toEqual([{ state: "submitted" }]);
  });

  it("imports are not gated: a Hired row imports into a works-with-minors role as Hired", async () => {
    const { hm, role } = await setup();
    const result = await confirmImport(hm, role.id, {
      csv: { text: "name,outcome\nCy Diaz,Hired\n", name: "export.csv" },
      choices: JSON.stringify({ outcomes: { hired: "hired" } }),
      assignments: JSON.stringify({}),
      zip: null,
    });
    expect(result).toMatchObject({ ok: true });
    const [cy] = await getDb()
      .select({ outcome: application.outcome })
      .from(application)
      .innerJoin(person, eq(person.id, application.personId))
      .where(eq(person.name, "Cy Diaz"));
    expect(cy.outcome).toBe("hired");
  });

  it("review: an ended application's checklist no longer changes (refused, unchanged)", async () => {
    const { hm, sam } = await setup();
    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "cleared" })).toMatchObject({ ok: true });
    expect(await recordHire(hm, sam, HIRE)).toMatchObject({ ok: true });
    expect(await setSafeguardCheck(hm, sam, { item: "background_check", state: "not_cleared" })).toMatchObject({
      ok: false,
      error: { code: "application_ended" },
    });
    expect((await getDb().select().from(safeguardCheck).where(eq(safeguardCheck.applicationId, sam)))[0].state).toBe("cleared");
  });

  it("review: a hire and a checklist change at the same moment never leave Hired with an uncleared check", async () => {
    for (let round = 0; round < 5; round++) {
      await resetDatabase();
      const { hm, sam } = await setup();
      await setSafeguardCheck(hm, sam, { item: "background_check", state: "cleared" });
      const [hire, change] = await Promise.all([
        recordHire(hm, sam, HIRE),
        setSafeguardCheck(hm, sam, { item: "background_check", state: "not_cleared" }),
      ]);
      const state = (await getDb().select().from(safeguardCheck).where(eq(safeguardCheck.applicationId, sam)))[0].state;
      // Either the change ran first (hire refused) or the hire ran first (change refused): never both.
      expect(hire.ok && change.ok).toBe(false);
      if (hire.ok) expect(state).toBe("cleared");
    }
  });

  it("review: an interviewer's Hired is refused by permission before the gate, and recorded", async () => {
    const { chad, sam } = await setup();
    const before = (await auditEvents()).length;
    expect(await recordHire(chad, sam, HIRE)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const added = (await auditEvents()).slice(before);
    expect(added).toEqual([expect.objectContaining({ outcome: "refused" })]);
  });
});
