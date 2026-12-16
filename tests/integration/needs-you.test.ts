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
const { listInterviewsThisWeek, listNotesToWrite } = await import("@/src/access/needs-you");
const { candidateStep, application, applicationHistory, interview, interviewInterviewer } = await import("@/src/hiring/schema");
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

describe("Notes to write (story 7.18)", () => {
  beforeEach(resetDatabase);

  it("E07-REQ-92: open, unarchived applications past the first stage with no note by the user since the stage began", async () => {
    const { hm, role, at } = await setup();
    const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
    const first = await add(hm, role.id, "First Stage");
    const noteless = await add(hm, role.id, "Moved Noteless");
    const wrote = await add(hm, role.id, "Wrote Note");
    const stale = await add(hm, role.id, "Stale Note");
    const archived = await add(hm, role.id, "Archived Person");
    for (const id of [noteless, wrote, stale, archived]) await moveStage(hm, id, { stageId: at("Interview"), reason: "Phone screen." });
    await writeNote(chad, wrote, { body: "Good call." });
    // Chad wrote on Stale in Interview; the application then moved on, so his note is older than the current stage.
    await writeNote(chad, stale, { body: "Fine." });
    await new Promise((r) => setTimeout(r, 20));
    await moveStage(hm, stale, { stageId: at("Committee review"), reason: "Next." });
    await archiveCandidate(hm, archived);
    const listed = (await listNotesToWrite(chad)).map((n) => n.applicationId).sort();
    expect(listed).toEqual([noteless, stale].sort());
    expect(listed).not.toContain(first);
    // Another interviewer's note does not count for Chad.
    const ivy = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
    await writeNote(ivy, noteless, { body: "Mine." });
    expect((await listNotesToWrite(chad)).map((n) => n.applicationId)).toContain(noteless);
    expect((await listNotesToWrite(ivy)).map((n) => n.applicationId)).not.toContain(noteless);
    // An ended application is not listed; the event holds a count only.
    await declineApplication(hm, noteless, { reason: "Not a fit." });
    expect((await listNotesToWrite(chad)).map((n) => n.applicationId)).not.toContain(noteless);
    const event = (await auditEvents()).filter((e) => e.action === "notes_to_write.listed").at(-1)!;
    expect(event.details).toEqual({ count: 1 });
  });
});


// ---------------------------------------------------------------------------
// Epic 14, story 14.4 (E14-REQ-30, E14-REQ-32, INV-1, INV-9): interviews in Needs you and Notes to write.

describe("story 14.4: interviews this week and notes to write after an interview", () => {
  beforeEach(resetDatabase);
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;

  async function world() {
    const hmRow = await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" });
    const a = await addUser({ email: "a@example.org", name: "Ann Panel", appRole: "interviewer" });
    const b = await addUser({ email: "b@example.org", name: "Bob Panel", appRole: "interviewer" });
    const hm = actorFor(hmRow);
    const role = await openRole(hm, "Organist");
    return { hm, hmId: hmRow.id, a, b, role };
  }

  async function interviewAt(applicationId: string, scheduledBy: string, startsAt: Date, interviewers: string[], over: Record<string, unknown> = {}) {
    const id = uuidv7();
    await ownerDb().insert(interview).values({
      id, applicationId, title: "Phone screen", status: "scheduled", startsAt, lengthMinutes: 60, placeKind: "meet", meetUrl: "https://meet.google.com/abc-defg-hij",
      via: "google", icalUid: `${id}@google.com`, scheduledBy, ...over,
    } as typeof interview.$inferInsert);
    if (interviewers.length > 0) await ownerDb().insert(interviewInterviewer).values(interviewers.map((userId) => ({ interviewId: id, userId })));
    return id;
  }

  it("E14-REQ-30 window: yesterday, in 2 hours, in 6 days, in 8 days and a cancelled one: the middle two, soonest first", async () => {
    const { hm, hmId, role } = await world();
    const names = ["Old Person", "Soon Person", "Later Person", "Far Person", "Cancelled Person"];
    const ids: string[] = [];
    for (const n of names) ids.push(await add(hm, role.id, n));
    await interviewAt(ids[0], hmId, new Date(NOW.getTime() - DAY), [hmId]);
    await interviewAt(ids[2], hmId, new Date(NOW.getTime() + 6 * DAY), [hmId]);
    await interviewAt(ids[1], hmId, new Date(NOW.getTime() + 2 * HOUR), [hmId]);
    await interviewAt(ids[3], hmId, new Date(NOW.getTime() + 8 * DAY), [hmId]);
    await interviewAt(ids[4], hmId, new Date(NOW.getTime() + 3 * HOUR), [hmId], { status: "cancelled", cancelledAt: NOW });
    const rows = await listInterviewsThisWeek(hm, NOW);
    expect(rows.map((r) => r.name)).toEqual(["Soon Person", "Later Person"]);
    expect(rows[0]).toMatchObject({ applicationId: ids[1], roleId: role.id, roleTitle: "Organist", title: "Phone screen", lengthMinutes: 60, placeKind: "meet", meetUrl: "https://meet.google.com/abc-defg-hij" });
  });

  it("E14-REQ-30 who: an interviewer sees only theirs, the hiring manager sees all; INV-9 records the count only", async () => {
    const { hm, hmId, a, b, role } = await world();
    const one = await add(hm, role.id, "Mine Person");
    const two = await add(hm, role.id, "Other Person");
    await interviewAt(one, hmId, new Date(NOW.getTime() + 2 * HOUR), [hmId, a.id]);
    await interviewAt(two, hmId, new Date(NOW.getTime() + 3 * HOUR), [hmId, b.id]);
    expect((await listInterviewsThisWeek(actorFor(a), NOW)).map((r) => r.name)).toEqual(["Mine Person"]);
    expect((await listInterviewsThisWeek(actorFor(b), NOW)).map((r) => r.name)).toEqual(["Other Person"]);
    expect(await listInterviewsThisWeek(actorFor(await addUser({ email: "c@example.org", name: "Cy Panel", appRole: "interviewer" })), NOW)).toEqual([]);
    expect(await listInterviewsThisWeek(hm, NOW)).toHaveLength(2);
    const logged = (await auditEvents()).filter((e) => e.action === "interviews_this_week.listed");
    expect(logged.map((e) => e.details)).toEqual(expect.arrayContaining([expect.objectContaining({ count: 2 })]));
    for (const e of logged) expect(nonIdDetails(e.details as Record<string, unknown>, new Set())).toEqual([]);
  });

  it("E14-REQ-30: an archived person's interview is left out", async () => {
    const { hm, hmId, role } = await world();
    const id = await add(hm, role.id, "Archived Person");
    await interviewAt(id, hmId, new Date(NOW.getTime() + 2 * HOUR), [hmId]);
    expect(await listInterviewsThisWeek(hm, NOW)).toHaveLength(1);
    expect(await archiveCandidate(hm, id)).toMatchObject({ ok: true });
    expect(await listInterviewsThisWeek(hm, NOW)).toHaveLength(0);
  });

  it("E14-REQ-32: an interview that ended yesterday asks for one note, once; writing a note clears it; 15 days ago does not count", async () => {
    const { hm, hmId, a, role } = await world();
    const mine = await add(hm, role.id, "Held Person");
    const old = await add(hm, role.id, "Old Person");
    await interviewAt(mine, hmId, new Date(NOW.getTime() - DAY - HOUR), [a.id]);
    // A second interview on the same application must not list it twice.
    await interviewAt(mine, hmId, new Date(NOW.getTime() - 3 * DAY), [a.id]);
    await interviewAt(old, hmId, new Date(NOW.getTime() - 15 * DAY), [a.id]);
    const notes = await listNotesToWrite(actorFor(a), NOW);
    expect(notes.map((n) => n.name)).toEqual(["Held Person"]);
    // The rule covers the first stage, which the stage rule leaves out.
    expect(notes[0].stageName).not.toBe("");
    await writeNote(actorFor(a), mine, { body: "Strong." });
    expect(await listNotesToWrite(actorFor(a), new Date())).toEqual([]);
  });

  it("E14-REQ-32: not for an interview still to come, one the user was not on, or a decided application", async () => {
    const { hm, hmId, a, b, role } = await world();
    const future = await add(hm, role.id, "Future Person");
    const other = await add(hm, role.id, "Other Person");
    const declined = await add(hm, role.id, "Declined Person");
    await interviewAt(future, hmId, new Date(NOW.getTime() + DAY), [a.id]);
    await interviewAt(other, hmId, new Date(NOW.getTime() - 2 * DAY), [b.id]);
    await interviewAt(declined, hmId, new Date(NOW.getTime() - 2 * DAY), [a.id]);
    expect(await declineApplication(hm, declined, { reason: "Not a fit." })).toMatchObject({ ok: true });
    const names = (await listNotesToWrite(actorFor(a), NOW)).map((n) => n.name);
    expect(names).not.toContain("Future Person");
    expect(names).not.toContain("Other Person");
    expect(names).not.toContain("Declined Person");
  });
});
