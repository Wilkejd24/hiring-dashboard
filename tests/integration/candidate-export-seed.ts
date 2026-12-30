// One row in every applicant table for one application, for the candidate export tests.

import { v7 as uuidv7 } from "uuid";
import type { UserActor } from "@/data/access";
import { loggedContact, message, messageAttachment, messageReply, replyAddress } from "@/data/comms/schema";
import { document, documentText } from "@/data/core/schema";
import {
  applicantLink,

  applicationDocument,
  applicationFormAnswer,
  applicationHistory,
  applicationVote,
  assessmentResult,
  candidateStep,
  candidateWriteup,
  committeeFeedback,
  interview,
  interviewInterviewer,
  interviewSlot,
  interviewScorecard,
  todayLater,
  note,
  noteMention,
  newHireDetails,
  onboarding,
  onboardingAnswer,
  onboardingExtra,
  onboardingTask,
  safeguardCheck,
  shareLink,
  shareLinkApplication,
  stepSubmission,
} from "@/data/hiring/schema";
import { sealDetails } from "@/data/hiring/new-hire-details-seal";
import { type FileStore } from "@/data/platform/files";
import { ownerDb } from "./helpers";

export type Tokens = Map<string, string[]>;

export const add = (tokens: Tokens, table: string, ...values: string[]) => tokens.set(table, [...(tokens.get(table) ?? []), ...values]);

/** Seeds one row in every applicant table for `applicationId`; returns the tokens that must appear in its owner's export. */
export async function seedApplication(opts: {
  tag: string;
  hm: UserActor;
  applicationId: string;
  personId: string;
  roleId: string;
  store: FileStore;
  tokens: Tokens;
  files: Map<string, Uint8Array>;
}) {
  const { tag, hm, applicationId, personId, roleId, store, tokens, files } = opts;
  const db = ownerDb();
  const now = new Date();
  add(tokens, "application", applicationId);
  add(tokens, "person", personId);

  const historyId = uuidv7();
  await db.insert(applicationHistory).values({ id: historyId, applicationId, actorUserId: hm.userId, kind: "rating_changed", toValue: "strong" });
  add(tokens, "application_history", historyId);

  const noteId = uuidv7();
  await db.insert(note).values({ id: noteId, applicationId, authorUserId: hm.userId, body: `${tag} note body` });
  add(tokens, "note", noteId, `${tag} note body`);
  await db.insert(noteMention).values({ noteId, userId: hm.userId, applicationId });
  add(tokens, "note_mention", noteId, noteId);

  await db.insert(candidateWriteup).values({
    applicationId,
    summary: `${tag} summary`,
    strengths: `${tag} strengths`,
    concerns: "",
    questions: "",
    version: 1,
    updatedBy: hm.userId,
  });
  add(tokens, "candidate_writeup", `${tag} summary`, `${tag} strengths`);

  await db.insert(applicationFormAnswer).values({ applicationId, content: [{ questionId: uuidv7(), label: "Why?", answer: `${tag} form answer` }] });
  add(tokens, "application_form_answer", `${tag} form answer`);

  const stepId = uuidv7();
  await db.insert(candidateStep).values({ id: stepId, applicationId, stepId: uuidv7(), kind: "intro_video", status: "completed", sentAt: now, sentBy: hm.userId, completedAt: now });
  add(tokens, "candidate_step", stepId);
  const submissionId = uuidv7();
  await db.insert(stepSubmission).values({
    id: submissionId,
    candidateStepId: stepId,
    applicationId,
    content: { kind: "intro_video", url: `https://video.example.org/${tag}`, note: "" },
    submittedAt: now,
  });
  add(tokens, "step_submission", submissionId, `https://video.example.org/${tag}`);

  // Two documents: one live with an odd, non-ASCII name; one removed.
  const docIds: string[] = [];
  for (const [i, name] of [`Lebenslauf ${tag} – Müller/../a:b?.pdf`, `${tag} old.txt`].entries()) {
    const id = uuidv7();
    const bytes = new TextEncoder().encode(`%PDF-1.4 ${tag} file ${i} ${id}`);
    await store.put(`documents/${id}`, bytes, { contentType: "application/pdf", size: bytes.byteLength });
    files.set(id, bytes);
    await db.insert(document).values({
      id,
      personId,
      storageKey: `documents/${id}`,
      fileName: name,
      mediaType: i === 0 ? "application/pdf" : "text/plain",
      sizeBytes: bytes.byteLength,
      sha256: "0".repeat(64),
      uploadedBy: hm.userId,
      removedAt: i === 1 ? now : null,
      removedBy: i === 1 ? hm.userId : null,
    });
    await db.insert(applicationDocument).values({ documentId: id, applicationId });
    await db.insert(documentText).values({ documentId: id, status: "searchable", method: "text", body: `${tag} extracted text ${i}` });
    add(tokens, "document", id);
    add(tokens, "application_document", id);
    add(tokens, "document_text", `${tag} extracted text ${i}`);
    docIds.push(id);
  }

  const resultId = uuidv7();
  await db.insert(assessmentResult).values({
    id: resultId,
    applicationId,
    assessment: "other",
    otherName: `${tag} test`,
    fields: { result: "x" } as never,
    documentId: docIds[0],
    source: "staff",
    recordedBy: hm.userId,
    recordedAt: now,
  });
  add(tokens, "assessment_result", resultId);

  const linkId = uuidv7();
  await db.insert(shareLink).values({ id: linkId, roleId, label: `${tag} committee`, tokenHash: crypto.getRandomValues(new Uint8Array(32)), createdBy: hm.userId });
  await db.insert(shareLinkApplication).values({ shareLinkId: linkId, roleId, applicationId, addedBy: hm.userId });
  add(tokens, "share_link_application", linkId, `${tag} committee`);

  await db.insert(safeguardCheck).values({ applicationId, item: "background_check", state: "submitted", setBy: hm.userId });
  add(tokens, "safeguard_check", "background_check");

  // Epic 8 story 8.1: the hire's start date.
  const onboardingId = uuidv7();
  await db.insert(onboarding).values({ id: onboardingId, applicationId, startDate: "2027-02-08", createdBy: hm.userId });
  add(tokens, "onboarding", onboardingId);
  const onboardingTaskId = uuidv7();
  await db.insert(onboardingTask).values({ id: onboardingTaskId, onboardingId, position: 0, title: `${tag} onboarding task`, assigneeKind: "hiring_manager", dueDate: "2027-02-01" });
  add(tokens, "onboarding_task", onboardingTaskId, `${tag} onboarding task`);
  // Story 8.6: sealed details; the export opens them (INV-7).
  const sealed = await sealDetails(
    { preferredName: "", address: { line1: `${tag} Maple Court`, line2: "", city: "Testville", region: "TS", postalCode: "00000" }, emergency: { name: "Test Contact", relationship: "Friend", phone: "555 010 0000" } },
    onboardingId,
  );
  await db.insert(newHireDetails).values({ onboardingId, sealed, submittedAt: new Date(), updatedAt: new Date() });
  add(tokens, "new_hire_details", `${tag} Maple Court`);
  // Story 20.4: the hire's own answer.
  await db.insert(onboardingAnswer).values({ onboardingId, question: "before", body: `${tag} quick word`, answeredAt: new Date() });
  add(tokens, "onboarding_answer", `${tag} quick word`);
  // Story 26.10: a thing given that no step names, waiting for their portal account.
  await db.insert(onboardingExtra).values({ id: uuidv7(), onboardingId, label: `${tag} lanyard`, givenOn: "2027-02-01", addedBy: hm.userId });
  add(tokens, "onboarding_extra", `${tag} lanyard`);

  const feedbackId = uuidv7();
  await db.insert(committeeFeedback).values({
    id: feedbackId,
    applicationId,
    receivedOn: "2026-12-02",
    source: "Personnel committee",
    body: `${tag} committee feedback`,
    recordedBy: hm.userId,
    updatedBy: hm.userId,
  });
  add(tokens, "committee_feedback", feedbackId, `${tag} committee feedback`);

  const voteId = uuidv7();
  await db.insert(applicationVote).values({ id: voteId, applicationId, body: "committee", outcome: "recommended", decidedOn: "2026-12-03", note: `${tag} vote note`, recordedBy: hm.userId });
  add(tokens, "application_vote", voteId, `${tag} vote note`);

  const messageId = uuidv7();
  await db.insert(message).values({
    id: messageId,
    applicationId,
    kind: "update",
    toEmail: `${tag.toLowerCase()}@example.org`,
    subject: `${tag} subject`,
    body: `${tag} message body`,
    status: "sent",
    sentAt: now,
    idempotencyKey: messageId,
    sentBy: hm.userId,
  });
  add(tokens, "message", messageId, `${tag} message body`);
  await db.insert(messageAttachment).values({ messageId, position: 0, documentId: docIds[0], fileName: `${tag} attached.pdf`, mediaType: "application/pdf", sizeBytes: 10 });
  add(tokens, "message_attachment", `${tag} attached.pdf`);

  const replyId = uuidv7();
  await db.insert(messageReply).values({ id: replyId, applicationId, userId: hm.userId, providerEmailId: `em_${tag}`, fromEmail: "from@example.org", subject: `${tag} re`, body: `${tag} reply body` });
  add(tokens, "message_reply", replyId, `${tag} reply body`);
  // The private address is left out of the export; the row is recognised by when it was made.
  const addressMade = new Date(Date.UTC(2026, 0, 1, 0, 0, 0, tag.charCodeAt(tag.length - 1) + tag.charCodeAt(0) * 10));
  await db.insert(replyAddress).values({ token: `secret-${tag}`, applicationId, userId: hm.userId, createdAt: addressMade });
  add(tokens, "reply_address", addressMade.toISOString());

  const contactId = uuidv7();
  await db.insert(loggedContact).values({ id: contactId, applicationId, contactedOn: "2026-12-01", way: "phone", note: `${tag} called`, loggedBy: hm.userId });
  add(tokens, "logged_contact", contactId, `${tag} called`);

  // Epic 14 (E14-REQ-19, INV-7): an interview and its interviewer are in the candidate's export.
  const interviewId = uuidv7();
  await db.insert(interview).values({
    id: interviewId,
    applicationId,
    title: `${tag} interview`,
    status: "scheduled",
    startsAt: new Date("2027-02-02T16:00:00Z"),
    lengthMinutes: 60,
    placeKind: "in_person",
    place: `${tag} room`,
    via: "ics",
    icalUid: `interview-${interviewId}@example.org`,
    scheduledBy: hm.userId,
  });
  await db.insert(interviewInterviewer).values({ interviewId, userId: hm.userId });
  add(tokens, "interview", interviewId, `${tag} interview`);
  add(tokens, "interview_interviewer", interviewId);
  // Story 14.5: a hand-picked time offered for an interview.
  const slotId = uuidv7();
  await db.insert(interviewSlot).values({ id: slotId, interviewId, startsAt: new Date("2027-02-03T16:30:00Z") });
  add(tokens, "interview_slot", slotId);
  await db.insert(interviewScorecard).values({ interviewId, userId: hm.userId, applicationId, recommendation: "yes", ratings: [], comment: `${tag} scorecard comment` });
  add(tokens, "interview_scorecard", `${tag} scorecard comment`);
  await db.insert(todayLater).values({ userId: hm.userId, kind: "new_reply", subjectId: applicationId, applicationId, hiddenAt: new Date(), until: new Date(Date.now() + 3_600_000) });
  add(tokens, "today_later");

  const personalLinkId = uuidv7();
  const tokenHash = `${tag.toLowerCase()}`.padEnd(64, "f");
  await db.insert(applicantLink).values({ id: personalLinkId, applicationId, tokenHash });
  add(tokens, "applicant_link", personalLinkId);

  return { docIds, tokenHash };
}
