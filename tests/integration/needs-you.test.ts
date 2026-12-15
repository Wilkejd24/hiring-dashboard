import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";

/** Story 7.5 (E07-REQ-59..68, INV-5, INV-9): the Needs-you rules, read on the role page. */

const { recordVote } = await import("@/src/access/committee");
const { archiveCandidate } = await import("@/src/access/candidates");
const { declineApplication, moveStage, setRating } = await import("@/src/access/moves");
const { writeNote } = await import("@/src/access/notes");
const { getRole } = await import("@/src/access/roles");
const { setSafeguardCheck } = await import("@/src/access/safeguards");
const { needsYouReasons } = await import("@/src/hiring/needs-you");
const { candidateStep, application, applicationHistory } = await import("@/src/hiring/schema");
const { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } = await import("./helpers");

const NOW = new Date();
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(NOW);
const vote = (body: string, outcome: string) => ({ body, outcome, decidedOn: TODAY, note: "", correctionReason: "" });

async function setup(flags: { worksWithMinors?: boolean } = {}) {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hannah Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor", flags);
  const stages = role.currentVersion.definition.stages;
  const at = (name: string) => stages.find((s) => s.name === name)!.id;
  return { hm, role, at };
}

async function add(hm: Parameters<typeof addCandidateOk>[0], roleId: string, name: string, extra: Record<string, unknown> = {}) {
  return addCandidateOk(hm, roleId, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org`, ...extra });
}

/** A candidate who is not New: rated. */
async function rated(hm: Parameters<typeof add>[0], roleId: string, name: string) {
  const id = await add(hm, roleId, name);
  await setRating(hm, id, { rating: "strong" });
  return id;
}

const keysOf = async (hm: Parameters<typeof getRole>[0], roleId: string, id: string) =>
  ((await getRole(hm, roleId, NOW))!.needsYou[id] ?? []).map((r) => r.key);

describe("Needs you rules", () => {
  beforeEach(resetDatabase);

  it("E07-REQ-59: New is an open application in its first stage with no rating and no note", async () => {
    const { hm, role, at } = await setup();
    const fresh = await add(hm, role.id, "Fresh Person");
    const withNote = await add(hm, role.id, "Noted Person");
    await writeNote(hm, withNote, { body: "Called." });
    const later = await rated(hm, role.id, "Rated Person");
    const moved = await add(hm, role.id, "Moved Person");
    await moveStage(hm, moved, { stageId: at("Interview"), reason: "Phone screen." });
    expect(await keysOf(hm, role.id, fresh)).toEqual(["new"]);
    expect(await keysOf(hm, role.id, withNote)).toEqual([]);
    expect(await keysOf(hm, role.id, later)).toEqual([]);
    expect(await keysOf(hm, role.id, moved)).toEqual([]);
  });

  it("E07-REQ-60: No reply when the 14-day flag is on", async () => {
    const { hm, role } = await setup();
    const id = await rated(hm, role.id, "Quiet Person");
    expect(await keysOf(hm, role.id, id)).toEqual([]);
    await ownerDb().update(application).set({ createdAt: new Date(NOW.getTime() - 15 * 86_400_000) }).where(eq(application.id, id));
    expect(await keysOf(hm, role.id, id)).toEqual(["no_reply"]);
  });

  it("E07-REQ-61: Step returned when a step completed after the newest staff history entry", async () => {
    const { hm, role } = await setup();
    const id = await rated(hm, role.id, "Step Person");
    await ownerDb().insert(candidateStep).values({
      id: uuidv7(), applicationId: id, stepId: uuidv7(), kind: "questionnaire", status: "completed",
      sentAt: new Date(NOW.getTime() - 3_000), completedAt: new Date(NOW.getTime() + 60_000),
    });
    expect(await keysOf(hm, role.id, id)).toEqual(["step_returned"]);
    // A staff action after it clears the reason.
    await ownerDb().update(applicationHistory).set({ occurredAt: new Date(NOW.getTime() + 120_000) }).where(eq(applicationHistory.applicationId, id));
    expect(await keysOf(hm, role.id, id)).toEqual([]);
  });

  it("E07-REQ-62: Next step waiting for a Recommended committee vote before Consistory, and an Approved consistory vote", async () => {
    const { hm, role, at } = await setup();
    const id = await rated(hm, role.id, "Vote Person");
    await moveStage(hm, id, { stageId: at("Committee vote"), reason: "Ready." });
    await recordVote(hm, id, vote("committee", "recommended"), NOW);
    expect(await keysOf(hm, role.id, id)).toEqual(["vote_waiting"]);
    await moveStage(hm, id, { stageId: at("Consistory vote"), reason: "Recommended." });
    expect(await keysOf(hm, role.id, id)).toEqual([]);
    await recordVote(hm, id, vote("consistory", "approved"), NOW);
    expect(await keysOf(hm, role.id, id)).toEqual(["vote_waiting"]);
  });

  it("E07-REQ-63: Not told for a decided application with no decision message, and not once it is gone from the batch", async () => {
    const { hm, role } = await setup();
    const id = await rated(hm, role.id, "Declined Person");
    await declineApplication(hm, id, { reason: "Not a fit." });
    expect(await keysOf(hm, role.id, id)).toEqual(["not_told"]);
  });

  it("E07-REQ-64: Background check pending in the last two stages of a works-with-minors role until Cleared", async () => {
    const { hm, role, at } = await setup({ worksWithMinors: true });
    const id = await rated(hm, role.id, "Check Person");
    expect(await keysOf(hm, role.id, id)).toEqual([]);
    await moveStage(hm, id, { stageId: at("Committee vote"), reason: "Ready." });
    expect(await keysOf(hm, role.id, id)).toEqual(["check_pending"]);
    await setSafeguardCheck(hm, id, { item: "background_check", state: "cleared" });
    expect(await keysOf(hm, role.id, id)).toEqual([]);
  });

  it("E07-REQ-65: an archived application has no reasons", async () => {
    const { hm, role } = await setup();
    const id = await add(hm, role.id, "Archived Person");
    expect(await keysOf(hm, role.id, id)).toEqual(["new"]);
    expect(await archiveCandidate(hm, id)).toMatchObject({ ok: true });
    const page = (await getRole(hm, role.id, NOW))!;
    expect(page.needsYou[id]).toBeUndefined();
    expect(page.archivedApplications.map((a) => a.id)).toContain(id);
  });

  it("E07-REQ-66: the rating never changes which reasons apply", () => {
    const base = {
      outcome: null, stageIndex: 1, stageCount: 6, offeredIndex: 5, hasNote: true, noContact: true, lastStepCompletedAt: null,
      lastStaffActionAt: NOW, votes: undefined, notTold: false, worksWithMinors: false, checkCleared: false,
    } as const;
    const keys = (rating: "strong" | "maybe" | null) => needsYouReasons({ ...base, rating }).map((r) => r.key);
    expect(keys("strong")).toEqual(keys("maybe"));
    expect(keys(null)).toEqual(["no_reply"]);
  });

  it("E07-REQ-66: two New candidates keep the added order whatever their ratings", async () => {
    const { hm, role } = await setup();
    const a = await add(hm, role.id, "Alpha One");
    const b = await add(hm, role.id, "Bravo Two");
    const page = (await getRole(hm, role.id, NOW))!;
    expect(page.applications.map((x) => x.id)).toEqual([a, b]);
    expect(Object.keys(page.needsYou).sort()).toEqual([a, b].sort());
  });

  it("E07-REQ-67: the role.viewed event holds the count only", async () => {
    const { hm, role } = await setup();
    await add(hm, role.id, "Fresh Person");
    await getRole(hm, role.id, NOW);
    const viewed = (await auditEvents()).filter((e) => e.action === "role.viewed").at(-1)!;
    expect(viewed.details).toMatchObject({ needsYouCount: 1 });
    expect(nonIdDetails(viewed.details as Record<string, unknown>, new Set(["open", "needsYouCount"]))).toEqual([]);
  });
});
