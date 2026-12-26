// Who outside a limited role's team sees nothing of it.

import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { addCandidate, archiveCandidate, getApplication, updateApplicant } from "@/data/access/candidates";
import { recordFeedback, recordVote } from "@/data/access/committee";
import { issueDocumentLink } from "@/data/access/document-links";
import { listDocuments, uploadDocument } from "@/data/access/documents";
import { exportCandidate } from "@/data/access/exports";
import { openImport, previewImport } from "@/data/access/import";
import { listInterviewAlerts } from "@/data/access/interview-alerts";
import { listInterviews, loadScheduleData } from "@/data/access/interviews";
import { draftMessage, listContacts, listDecisionRecipients, listMessages } from "@/data/access/messages";
import { moveStage, setRating } from "@/data/access/moves";
import { getToday, setLater } from "@/data/access/today";
import { listInterviewsThisWeek, listNotesToWrite } from "@/data/access/needs-you";
import { editNote, writeNote } from "@/data/access/notes";
import { getRecordsPage, placeLegalHold } from "@/data/access/records";
import { LIMITED_RECORD_TYPES } from "@/data/access/role-limit";
import { getRole, getRolePreview, listRoles, updateRole } from "@/data/access/roles";
import { saveRoleTeam } from "@/data/access/role-team";
import { listScorecards, saveScorecard, saveScorecardItems } from "@/data/access/scorecards";
import { searchCandidates } from "@/data/access/search";
import { createShareLink, listShareLinks, revokeShareLink } from "@/data/access/share-links";
import { saveWriteup } from "@/data/access/writeups";
import { person } from "@/data/core/schema";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk } from "./helpers";
import {
  NAME,
  admin,
  lead,
  member,
  outsider,
  interviewer,
  roleId,
  openRoleId,
  applicationId,
  invite,
  refused,
  OPEN_TYPES,
  setUpFile,
} from "./role-limit-setup";

setUpFile();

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

it("classifies every record type the data access layer uses", () => {
  const dir = "data/access";
  const used = new Set(
    readdirSync(dir).flatMap((f) => [...readFileSync(`${dir}/${f}`, "utf8").matchAll(/type: "([a-z_]+)"/g)].map((m) => m[1])),
  );
  expect([...used].filter((t) => !LIMITED_RECORD_TYPES.has(t) && !OPEN_TYPES.includes(t))).toEqual([]);
});
