import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { addCandidate, archiveCandidate, getApplication, updateApplicant } from "@/data/access/candidates";
import { recordFeedback, recordVote } from "@/data/access/committee";
import { issueDocumentLink } from "@/data/access/document-links"; import { listDocuments, uploadDocument } from "@/data/access/documents";
import { exportCandidate } from "@/data/access/exports";
import { confirmImport } from "@/data/access/import-confirm"; import { openImport, previewImport } from "@/data/access/import";
import { listInterviewAlerts } from "@/data/access/interview-alerts";
import { listInterviews, loadScheduleData } from "@/data/access/interviews";
import { keepInMind, listKeepInMind, removeFromKeepInMind } from "@/data/access/keep-in-mind";
import { draftMessage, listContacts, listDecisionRecipients, listMessages } from "@/data/access/messages";
import { moveStage, setRating } from "@/data/access/moves";
import { getToday, setLater } from "@/data/access/today";
import { listInterviewsThisWeek, listNotesToWrite } from "@/data/access/needs-you";
import { editNote, writeNote } from "@/data/access/notes";
import { getRecordsPage, placeLegalHold } from "@/data/access/records";
import { isRecordAllowed, LIMITED_RECORD_TYPES } from "@/data/access/role-limit";
import { getRole, getRolePreview, listRoles, updateRole } from "@/data/access/roles";
import { saveRoleTeam } from "@/data/access/role-team";
import { listScorecards, saveScorecard, saveScorecardItems } from "@/data/access/scorecards";
import { searchCandidates } from "@/data/access/search";
import { createShareLink, listShareLinks, revokeShareLink } from "@/data/access/share-links";
import { saveWriteup } from "@/data/access/writeups";
import { person } from "@/data/core/schema";
import { application, interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Epic 16 story 2: a limited role is closed, on the server, to everyone but its lead, team, admins and (for one candidate) invited interviewers. */

const NAME = "Quentin Hidden";
const HEADER = "name,email address,phone,source,stage,outcome,decision date,screening sort";
let admin: UserActor, lead: UserActor, member: UserActor, outsider: UserActor, interviewer: UserActor;
let roleId: string, openRoleId: string, applicationId: string;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "a@example.org", name: "Ada Admin", appRole: "admin" }));
  lead = actorFor(await addUser({ email: "l@example.org", name: "Lee Lead" }));
  member = actorFor(await addUser({ email: "m@example.org", name: "Mel Member", appRole: "interviewer" }));
  outsider = actorFor(await addUser({ email: "o@example.org", name: "Ola Outsider" }));
  interviewer = actorFor(await addUser({ email: "i@example.org", name: "Ivy Interviewer", appRole: "interviewer" }));
  roleId = (await openRole(admin, "Quiet Role")).id;
  openRoleId = (await openRole(admin, "Open Role")).id;
  applicationId = await addCandidateOk(admin, roleId, { name: NAME, email: "quentin@example.com" });
  expect(await saveRoleTeam(admin, roleId, { leadId: lead.userId, memberIds: [member.userId], limited: true })).toMatchObject({ ok: true });
});

async function invite(userId: string, status: "scheduled" | "cancelled" = "scheduled") {
  const id = uuidv7();
  const startsAt = new Date(Date.now() + 86_400_000);
  await getDb().insert(interview).values({
    id,
    applicationId,
    title: "Interview",
    status,
    startsAt,
    lengthMinutes: 30,
    placeKind: "phone",
    place: "Office phone",
    via: "ics",
    scheduledBy: lead.userId,
    ...(status === "cancelled" ? { cancelledAt: new Date() } : {}),
  });
  await getDb().insert(interviewInterviewer).values({ interviewId: id, userId });
  return id;
}

/** Every refusal is the same, names nobody and is in the access log. */
async function refused(run: () => Promise<unknown>) {
  const before = (await auditEvents()).filter((e) => e.outcome === "refused").length;
  let message: string;
  try {
    const result = (await run()) as { ok: boolean; error?: { code: string; message: string } };
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    message = result.error!.message;
  } catch (error) {
    expect(error).toBeInstanceOf(AccessRefusedError);
    message = (error as Error).message;
  }
  expect(message).not.toContain(NAME);
  expect(message).not.toContain("Quiet");
  const events = (await auditEvents()).filter((e) => e.outcome === "refused");
  expect(events.length).toBeGreaterThan(before);
  expect(JSON.stringify(events.at(-1)!.details)).toContain("limited_role");
  expect(JSON.stringify(events)).not.toContain(NAME);
}

describe("a limited role", () => {
  it("refuses every record path to someone outside the team", async () => {
    const stage = (await getRole(admin, roleId))!.role.currentVersion.definition.stages[1].id;
    const interviewId = await invite(admin.userId);
    const note = await writeNote(admin, applicationId, { body: "A note" });
    if (!note.ok) throw new Error("note");
    const pdf = new TextEncoder().encode("plain text document");
    const doc = await uploadDocument(admin, applicationId, { name: "cv.txt", bytes: pdf });
    if (!doc.ok) throw new Error(doc.error.message);
    const link = await createShareLink(admin, roleId, { label: "Committee", applicationIds: [applicationId] });
    if (!link.ok) throw new Error(link.error.message);

    for (const run of [
      () => getRole(outsider, roleId),
      () => getRolePreview(outsider, roleId),
      () => setLater(outsider, { subject: "application", id: applicationId, kinds: ["new_reply"] }, false),
      () => updateRole(outsider, roleId, { title: "Taken" }),
      () => saveRoleTeam(outsider, roleId, { leadId: outsider.userId, memberIds: [], limited: true }),
      () => getApplication(outsider, applicationId),
      () => addCandidate(outsider, roleId, { name: "New Person" }),
      () => updateApplicant(outsider, applicationId, { name: "Changed" }),
      () => archiveCandidate(outsider, applicationId),
      () => listDocuments(outsider, applicationId),
      () => uploadDocument(outsider, applicationId, { name: "cv.txt", bytes: pdf }),
      () => issueDocumentLink(outsider, doc.data.documentId, "view"),
      () => listInterviews(outsider, applicationId),
      () => listScorecards(outsider, applicationId),
      () => saveScorecard(outsider, interviewId, { recommendation: "yes", ratings: [], comment: "" }),
      () => saveScorecardItems(outsider, roleId, "x"),
      () => loadScheduleData(outsider, applicationId),
      () => listMessages(outsider, applicationId),
      () => listContacts(outsider, applicationId),
      () => draftMessage(outsider, applicationId, uuidv7()),
      () => listDecisionRecipients(outsider, roleId),
      () => moveStage(outsider, applicationId, { stageId: stage }),
      () => setRating(outsider, applicationId, { rating: null }),
      () => writeNote(outsider, applicationId, { body: "x" }),
      () => editNote(outsider, note.data.noteId, { body: "y" }),
      () => recordFeedback(outsider, applicationId, {}),
      () => recordVote(outsider, applicationId, {}),
      () => saveWriteup(outsider, applicationId, {}),
      () => createShareLink(outsider, roleId, { label: "x", applicationIds: [applicationId] }),
      () => listShareLinks(outsider, roleId),
      () => revokeShareLink(outsider, link.data.id),
      () => openImport(outsider, roleId),
      () => previewImport(outsider, roleId, { csv: null }),
      () => placeLegalHold(outsider, { scope: "role", targetId: roleId, reason: "x" }),
    ]) {
      await refused(run);
    }
    expect(interviewId).toBeTruthy();
    const personId = (await getDb().select().from(application).where(eq(application.id, applicationId)))[0].personId;
    expect(await exportCandidate(outsider, personId)).not.toMatchObject({ ok: true });
  });

  it("leaves it out of every list for someone outside the team", async () => {
    // A stage past the first and an interview make the candidate show up in the work lists.
    const stage = (await getRole(admin, roleId))!.role.currentVersion.definition.stages[1].id;
    expect(await moveStage(admin, applicationId, { stageId: stage })).toMatchObject({ ok: true });
    await invite(admin.userId);
    await placeLegalHold(admin, { scope: "role", targetId: roleId, reason: "Held" });

    expect((await listRoles(outsider)).map((r) => r.id)).toEqual([openRoleId]);
    const found = await searchCandidates(outsider, { q: "Quentin" });
    expect(found).toMatchObject({ ok: true, data: { results: [], roles: [{ id: openRoleId }] } });
    expect(JSON.stringify(await getToday(outsider))).not.toContain(NAME);
    expect(JSON.stringify(await getToday(lead))).toContain(NAME);
    expect(await listNotesToWrite(outsider)).toEqual([]);
    expect(await listInterviewsThisWeek(outsider)).toEqual([]);
    expect((await listInterviewAlerts(outsider)).changes).toEqual([]);
    expect((await getRecordsPage(outsider)).holds).toEqual([]);

    expect((await listRoles(lead)).map((r) => r.id).sort()).toEqual([roleId, openRoleId].sort());
    expect((await listNotesToWrite(lead)).map((n) => n.applicationId)).toEqual([applicationId]);
    expect((await listInterviewsThisWeek(lead)).map((n) => n.applicationId)).toEqual([applicationId]);
    expect((await getRecordsPage(lead)).holds).toHaveLength(1);
  });

  it("is open to the lead, team and admins, within their app role", async () => {
    for (const actor of [admin, lead, member]) {
      expect((await getRole(actor, roleId))!.applications).toHaveLength(1);
      expect(await getApplication(actor, applicationId)).toMatchObject({ id: applicationId, invitedOnly: false });
      expect(await searchCandidates(actor, { q: "Quentin" })).toMatchObject({ ok: true, data: { results: [{ applicationId }] } });
    }
    // A team member who is an interviewer still can't manage.
    await expect(listDecisionRecipients(member, roleId)).rejects.toBeInstanceOf(AccessRefusedError);
  });

  it("lets an invited interviewer see that candidate and write a note, and nothing more", async () => {
    const otherId = await addCandidateOk(admin, roleId, { name: "Second Person" });
    await invite(interviewer.userId);
    expect(await getApplication(interviewer, applicationId)).toMatchObject({ invitedOnly: true });
    expect(await writeNote(interviewer, applicationId, { body: "Good talk" })).toMatchObject({ ok: true });
    expect(await listDocuments(interviewer, applicationId)).toEqual([]);
    const found = await searchCandidates(interviewer, { q: "Person" });
    expect(found).toMatchObject({ ok: true, data: { results: [] } });
    await refused(() => getApplication(interviewer, otherId));
    await refused(() => getRole(interviewer, roleId));

    // An invited hiring manager sees, but can't manage.
    await invite(outsider.userId);
    expect(await getApplication(outsider, applicationId)).toMatchObject({ invitedOnly: true });
    await refused(() => updateApplicant(outsider, applicationId, { name: "Changed" }));
    await refused(() => setRating(outsider, applicationId, { rating: null }));
  });

  it("does not count a cancelled invitation", async () => {
    await invite(interviewer.userId, "cancelled");
    await refused(() => getApplication(interviewer, applicationId));
  });

  it("never names the hidden application or applicant elsewhere", async () => {
    // Also applied to an open role: the outsider sees that one, without a word about the other.
    const otherId = await addCandidateOk(admin, openRoleId, { name: NAME, email: "quentin@example.com" });
    expect((await getApplication(outsider, otherId))!.otherApplications).toEqual([]);
    expect((await getApplication(lead, otherId))!.otherApplications).toHaveLength(1);

    // Nor does taking someone else's address.
    await addCandidateOk(admin, roleId, { name: "Third Secret", email: "third@example.com" });
    const mine = await addCandidateOk(outsider, openRoleId, { name: "Mine", email: "mine@example.com" });
    const taken = await updateApplicant(outsider, mine, { name: "Mine", email: "third@example.com" });
    expect(taken).toMatchObject({ ok: false, error: { code: "email_taken" } });
    expect(JSON.stringify(taken)).not.toContain("Third Secret");
    expect((await getDb().select().from(person).where(eq(person.email, "third@example.com")))).toHaveLength(1);
  });
});

describe("an applicant who is also in a limited role", () => {
  it("is not linked by someone who only guesses the email address", async () => {
    for (const input of [{}, { confirmSamePerson: true }]) {
      const added = await addCandidate(outsider, openRoleId, { name: "Guess", email: "quentin@example.com", ...input });
      expect(added).toMatchObject({ ok: false, error: { code: "forbidden", message: "Only an admin can add this email address here." } });
      expect(JSON.stringify(added)).not.toContain(NAME);
    }
    expect(await getDb().select().from(application).where(eq(application.roleId, openRoleId))).toHaveLength(0);
  });

  it("gives nothing away about the limited role itself", async () => {
    await refused(() => addCandidate(outsider, roleId, { name: "Guess", email: "quentin@example.com", confirmSamePerson: true }));
  });

  it("is skipped by an import from outside the team", async () => {
    const cols = HEADER.split(",").length;
    const csv = { text: `${HEADER}\nGuess,quentin@example.com${",".repeat(cols - 2)}\n`, name: "export.csv" };
    const preview = await previewImport(outsider, openRoleId, { csv });
    expect(preview).toMatchObject({ ok: true, data: { counts: { create: 0, linked: 0, skipped: 1 } } });
    expect(JSON.stringify(preview)).not.toContain(NAME);
    expect(await confirmImport(outsider, openRoleId, { csv, zip: null })).toMatchObject({ ok: true, data: { imported: 0, skippedRows: 1 } });
    expect(await getDb().select().from(application).where(eq(application.roleId, openRoleId))).toHaveLength(0);
  });

  it("keeps the shared name, email and phone to people who see every application", async () => {
    const openId = await addCandidateOk(admin, openRoleId, { name: NAME, email: "quentin@example.com" });
    await refused(() => updateApplicant(outsider, openId, { name: NAME, email: "redirect@example.com" }));
    await refused(() => updateApplicant(outsider, openId, { name: "Renamed", email: "quentin@example.com" }));
    expect(await updateApplicant(outsider, openId, { name: NAME, email: "quentin@example.com", source: "Referral" })).toMatchObject({ ok: true });
    expect(await updateApplicant(lead, openId, { name: "Q. Hidden", email: "quentin@example.com", source: "Referral" })).toMatchObject({ ok: true });
  });

  it("keeps the keep-in-mind note, and changing the mark, to people who see every application", async () => {
    const openId = await addCandidateOk(admin, openRoleId, { name: NAME, email: "quentin@example.com" });
    expect(await keepInMind(lead, applicationId, { note: "Said in the closed search" })).toMatchObject({ ok: true });
    expect((await getApplication(outsider, openId))!.keptInMind).toEqual({ note: null });
    expect((await listKeepInMind(outsider)).map((k) => k.note)).toEqual([null]);
    await refused(() => keepInMind(outsider, openId, { note: "Changed" }));
    const { personId } = (await listKeepInMind(lead))[0]!;
    await refused(() => removeFromKeepInMind(outsider, personId));
    expect((await listKeepInMind(lead)).map((k) => k.note)).toEqual(["Said in the closed search"]);
    expect((await getApplication(lead, openId))!.keptInMind).toEqual({ note: "Said in the closed search" });
    expect(await removeFromKeepInMind(lead, personId)).toMatchObject({ ok: true, data: { removed: true } });
  });

  it("lets an invited hiring manager answer only their own interview, and no onboarding", async () => {
    const theirs = await invite(outsider.userId);
    const others = await invite(interviewer.userId);
    const viewer = { userId: outsider.userId, appRole: outsider.appRole };
    const confirm = (id: string) => isRecordAllowed(getDb(), viewer, { permission: "message.send", action: "interview.confirmed", record: { type: "interview", id } });
    expect(await confirm(theirs)).toBe(true);
    expect(await confirm(others)).toBe(false);
  });
});

/** Record types that hold no role's data. A new type must go here or into role-limit's targets. */
const OPEN_TYPES = [
  // "comparison" is refusal-only; getComparison applies the limit to each candidate itself.
  // "onboarding" is the New hires list, with no one record; listNewHires applies the limit to each hire itself.
  "access_log", "applicant_link", "automatic_email", "calendar_connection", "communication_attachment", "communication_item", "communication_plan", "communication_request", "communication_setup", "company_file", "comparison", "inbound_email", "intake_attempt", "interview_template", "message_release", "planning_center_event",
  "message_template", "onboarding", "onboarding_good_to_know", "onboarding_reminders", "onboarding_template", "portal_link", "portal_notice", "purge_run", "receipt", "receipt_file", "receipt_hand_in", "receipt_move", "receipt_move_file", "receipt_person", "receipt_place", "receipt_setup", "receipt_spending", "receipt_trip", "records", "report", "scheduling_settings", "settings",
  "staff_calendar_connection", "system", "time_off", "time_off_setup", "user", "website_kit",
];

it("classifies every record type the data access layer uses", () => {
  const dir = "data/access";
  const used = new Set(
    readdirSync(dir).flatMap((f) => [...readFileSync(`${dir}/${f}`, "utf8").matchAll(/type: "([a-z_]+)"/g)].map((m) => m[1])),
  );
  expect([...used].filter((t) => !LIMITED_RECORD_TYPES.has(t) && !OPEN_TYPES.includes(t))).toEqual([]);
});

describe("the hiring team", () => {
  it("is off by default, and everyone sees every role", async () => {
    expect((await getRole(outsider, openRoleId))!.team).toEqual({ lead: null, members: [], limited: false });
  });

  it("refuses a limit that would hide the role from whoever sets it, and records changes by id", async () => {
    const result = await saveRoleTeam(outsider, openRoleId, { leadId: lead.userId, memberIds: [], limited: true });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await saveRoleTeam(outsider, openRoleId, { leadId: outsider.userId, memberIds: [outsider.userId, member.userId], limited: true })).toMatchObject({ ok: true });
    expect((await getRole(outsider, openRoleId))!.team).toMatchObject({ lead: { userId: outsider.userId }, members: [{ userId: member.userId }], limited: true });
    const event = (await auditEvents()).filter((e) => e.action === "role.team_changed" && e.outcome === "allowed").at(-1)!;
    expect(event.details).toEqual({ hiringLeadId: outsider.userId, teamUserIds: [member.userId], limited: true });
  });

  it("is refused to an interviewer", async () => {
    expect(await saveRoleTeam(member, roleId, { leadId: member.userId, memberIds: [], limited: false })).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});
