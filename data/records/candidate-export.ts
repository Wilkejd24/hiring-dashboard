import { asc, eq, getTableName, inArray, or } from "drizzle-orm";
import { type PgTable } from "drizzle-orm/pg-core";
import { loggedContact, message, messageAttachment, messageReply, replyAddress } from "@/data/comms/schema";
import { document, documentText, person, user } from "@/data/core/schema";
import { safeZipName } from "@/data/core/zip-stream";
import { ofRole, versionsOf } from "@/data/hiring/role-versions";
import { openDetails } from "@/data/hiring/new-hire-details-seal";
import {
  applicantLink,
  application,
  applicationDocument,
  interview,
  interviewInterviewer,
  interviewScorecard,
  interviewSlot,
  applicationFormAnswer,
  applicationHistory,
  applicationVote,
  assessmentResult,
  candidateStep,
  committeeFeedback,
  candidateWriteup,
  keepInMind,
  legalHold,
  note,
  noteMention,
  role,
  newHireDetails,
  onboarding,
  onboardingAnswer,
  onboardingExtra,
  onboardingTask,
  safeguardCheck,
  shareLink,
  shareLinkApplication,
  stepSubmission,
  todayLater,
} from "@/data/hiring/schema";
import { stageLabel, stageLabelText } from "@/data/hiring/setup-definition";
import type { Tx } from "@/data/platform/db";
import { CANDIDATE_EXPORT_TABLES } from "./candidate-export-tables";
import { type Json, type Row, collectStaff, serialize } from "./export-row-json";

/**
 * One candidate's complete record (story 6.8, E06-REQ-16, 17, 19, INV-7):
 * every row of every table that holds the candidate's data, read in one
 * transaction, and the ZIP entries that carry it. Story 6.9 reuses both for
 * each candidate folder of the whole-system export.
 *
 * Rows go out whole (every column), dates as ISO UTC, so a new column is
 * exported without a change here. Left out: generated search vectors and
 * token hashes (credentials, not the candidate's data). Each column that
 * references a staff user gains that user's name beside it. Audit events are
 * never exported.
 */

export const CANDIDATE_EXPORT_TABLE_NAMES: readonly string[] = CANDIDATE_EXPORT_TABLES.map((t) => getTableName(t));

/** Where a document sits in the ZIP. */
export function documentPath(documentId: string, fileName: string): string {
  return `documents/${documentId}-${safeZipName(fileName)}`;
}

export type CandidateFile = { documentId: string; storageKey: string; path: string; entry: Json };

/** A candidate's record, ready to write. `data` becomes `record.json`. */
export type CandidateRecord = {
  personId: string;
  applicationCount: number;
  documentCount: number;
  files: CandidateFile[];
  data: Json;
};

const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

/**
 * Reads everything of one candidate in `tx`. Null when the person does not exist. Without `withOnboarding` the
 * onboarding part, with the new hire's own details, is not read, and the record says so (story 19.22).
 */
export async function candidateRecordTx(tx: Tx, personId: string, { withOnboarding }: { withOnboarding: boolean }): Promise<CandidateRecord | null> {
  const [p] = await tx.select().from(person).where(eq(person.id, personId));
  if (!p) return null;
  const apps = await tx.select().from(application).where(eq(application.personId, personId)).orderBy(asc(application.createdAt), asc(application.id));
  const appIds = apps.map((a) => a.id);
  const roleIds = [...new Set(apps.map((a) => a.roleId))];
  const none = <T>() => Promise.resolve([] as T[]);
  const forApps = appIds.length > 0;

  const docs = await tx.select().from(document).where(eq(document.personId, personId)).orderBy(asc(document.uploadedAt), asc(document.id));
  const docIds = docs.map((d) => d.id);
  // One query at a time: a transaction is one connection.
  const texts = docIds.length ? await tx.select().from(documentText).where(inArray(documentText.documentId, docIds)) : [];
  const appDocs = docIds.length ? await tx.select().from(applicationDocument).where(inArray(applicationDocument.documentId, docIds)) : [];

  const roles = await (roleIds.length ? tx.select({ id: role.id, title: role.title, status: role.status }).from(role).where(inArray(role.id, roleIds)) : none<{ id: string; title: string; status: string }>());
  const history = await (forApps ? tx.select().from(applicationHistory).where(inArray(applicationHistory.applicationId, appIds)).orderBy(asc(applicationHistory.occurredAt), asc(applicationHistory.id)) : none<typeof applicationHistory.$inferSelect>());
  const notes = await (forApps ? tx.select().from(note).where(inArray(note.applicationId, appIds)).orderBy(asc(note.createdAt), asc(note.id)) : none<typeof note.$inferSelect>());
  const mentions = await (forApps ? tx.select().from(noteMention).where(inArray(noteMention.applicationId, appIds)).orderBy(asc(noteMention.createdAt), asc(noteMention.userId)) : none<typeof noteMention.$inferSelect>());
  const writeups = await (forApps ? tx.select().from(candidateWriteup).where(inArray(candidateWriteup.applicationId, appIds)) : none<typeof candidateWriteup.$inferSelect>());
  const formAnswers = await (forApps ? tx.select().from(applicationFormAnswer).where(inArray(applicationFormAnswer.applicationId, appIds)) : none<typeof applicationFormAnswer.$inferSelect>());
  const steps = await (forApps ? tx.select().from(candidateStep).where(inArray(candidateStep.applicationId, appIds)).orderBy(asc(candidateStep.sentAt), asc(candidateStep.id)) : none<typeof candidateStep.$inferSelect>());
  const submissions = await (forApps ? tx.select().from(stepSubmission).where(inArray(stepSubmission.applicationId, appIds)).orderBy(asc(stepSubmission.submittedAt), asc(stepSubmission.id)) : none<typeof stepSubmission.$inferSelect>());
  const assessments = await (forApps ? tx.select().from(assessmentResult).where(inArray(assessmentResult.applicationId, appIds)).orderBy(asc(assessmentResult.recordedAt), asc(assessmentResult.id)) : none<typeof assessmentResult.$inferSelect>());
  const picks = await (forApps
    ? tx
        .select({ pick: shareLinkApplication, label: shareLink.label })
        .from(shareLinkApplication)
        .innerJoin(shareLink, eq(shareLink.id, shareLinkApplication.shareLinkId))
        .where(inArray(shareLinkApplication.applicationId, appIds))
        .orderBy(asc(shareLinkApplication.addedAt))
    : none<{ pick: typeof shareLinkApplication.$inferSelect; label: string }>());
  const checks = await (forApps ? tx.select().from(safeguardCheck).where(inArray(safeguardCheck.applicationId, appIds)).orderBy(asc(safeguardCheck.item)) : none<typeof safeguardCheck.$inferSelect>());
  const onboardings = await (forApps && withOnboarding ? tx.select().from(onboarding).where(inArray(onboarding.applicationId, appIds)).orderBy(asc(onboarding.createdAt)) : none<typeof onboarding.$inferSelect>());
  const onboardingIds = onboardings.map((o) => o.id);
  const onboardingTasks = await (onboardingIds.length
    ? tx.select().from(onboardingTask).where(inArray(onboardingTask.onboardingId, onboardingIds)).orderBy(asc(onboardingTask.dueDate), asc(onboardingTask.position))
    : none<typeof onboardingTask.$inferSelect>());
  // Story 8.6 (AD-E8-4): the new hire's sealed details are opened for the export (INV-7); whoever manages onboarding only.
  const detailRows = await (onboardingIds.length ? tx.select().from(newHireDetails).where(inArray(newHireDetails.onboardingId, onboardingIds)) : none<typeof newHireDetails.$inferSelect>());
  // Story 20.4: the hire's own answers.
  const answers = await (onboardingIds.length ? tx.select().from(onboardingAnswer).where(inArray(onboardingAnswer.onboardingId, onboardingIds)).orderBy(asc(onboardingAnswer.answeredAt)) : none<typeof onboardingAnswer.$inferSelect>());
  // Story 26.10: the lines not yet on a staff member's record.
  const extras = await (onboardingIds.length ? tx.select().from(onboardingExtra).where(inArray(onboardingExtra.onboardingId, onboardingIds)) : none<typeof onboardingExtra.$inferSelect>());
  const openedDetails = new Map<string, unknown>();
  for (const d of detailRows) openedDetails.set(d.onboardingId, await openDetails(d.sealed, d.onboardingId));
  const messages = await (forApps ? tx.select().from(message).where(inArray(message.applicationId, appIds)).orderBy(asc(message.createdAt), asc(message.id)) : none<typeof message.$inferSelect>());
  const attachments = await (messages.length ? tx.select().from(messageAttachment).where(inArray(messageAttachment.messageId, messages.map((m) => m.id))).orderBy(asc(messageAttachment.messageId), asc(messageAttachment.position)) : none<typeof messageAttachment.$inferSelect>());
  const replies = await (forApps ? tx.select().from(messageReply).where(inArray(messageReply.applicationId, appIds)).orderBy(asc(messageReply.receivedAt), asc(messageReply.id)) : none<typeof messageReply.$inferSelect>());
  const addresses = await (forApps ? tx.select().from(replyAddress).where(inArray(replyAddress.applicationId, appIds)).orderBy(asc(replyAddress.createdAt)) : none<typeof replyAddress.$inferSelect>());
  const contacts = await (forApps ? tx.select().from(loggedContact).where(inArray(loggedContact.applicationId, appIds)).orderBy(asc(loggedContact.contactedOn), asc(loggedContact.id)) : none<typeof loggedContact.$inferSelect>());
  const links = await (forApps ? tx.select().from(applicantLink).where(inArray(applicantLink.applicationId, appIds)).orderBy(asc(applicantLink.createdAt), asc(applicantLink.id)) : none<typeof applicantLink.$inferSelect>());
  const feedback = await (forApps ? tx.select().from(committeeFeedback).where(inArray(committeeFeedback.applicationId, appIds)).orderBy(asc(committeeFeedback.recordedAt), asc(committeeFeedback.id)) : none<typeof committeeFeedback.$inferSelect>());
  const votes = await (forApps ? tx.select().from(applicationVote).where(inArray(applicationVote.applicationId, appIds)).orderBy(asc(applicationVote.recordedAt), asc(applicationVote.id)) : none<typeof applicationVote.$inferSelect>());
  const interviews = await (forApps ? tx.select().from(interview).where(inArray(interview.applicationId, appIds)).orderBy(asc(interview.startsAt), asc(interview.id)) : none<typeof interview.$inferSelect>());
  const interviewers = await (interviews.length ? tx.select().from(interviewInterviewer).where(inArray(interviewInterviewer.interviewId, interviews.map((i) => i.id))).orderBy(asc(interviewInterviewer.createdAt), asc(interviewInterviewer.userId)) : none<typeof interviewInterviewer.$inferSelect>());
  const scorecards = await (forApps ? tx.select().from(interviewScorecard).where(inArray(interviewScorecard.applicationId, appIds)).orderBy(asc(interviewScorecard.submittedAt), asc(interviewScorecard.userId)) : none<typeof interviewScorecard.$inferSelect>());
  const slots = await (interviews.length ? tx.select().from(interviewSlot).where(inArray(interviewSlot.interviewId, interviews.map((i) => i.id))).orderBy(asc(interviewSlot.startsAt), asc(interviewSlot.id)) : none<typeof interviewSlot.$inferSelect>());
  const putOff = await (forApps ? tx.select().from(todayLater).where(inArray(todayLater.applicationId, appIds)).orderBy(asc(todayLater.hiddenAt), asc(todayLater.userId), asc(todayLater.kind)) : none<typeof todayLater.$inferSelect>());
  const holds = await tx
    .select()
    .from(legalHold)
    .where(roleIds.length ? or(eq(legalHold.personId, personId), inArray(legalHold.roleId, roleIds)) : eq(legalHold.personId, personId))
    .orderBy(asc(legalHold.placedAt), asc(legalHold.id));
  const marks = await tx.select().from(keepInMind).where(eq(keepInMind.personId, personId));
  const versions = await versionsOf(tx, roleIds);
  const versionsFor = ofRole(versions);

  // Every staff user the record names, then their names in one read.
  const staffIds = new Set<string>();
  const sets: [PgTable, Row[]][] = [
    [person, [p]],
    [document, docs],
    [documentText, texts],
    [application, apps],
    [applicationHistory, history],
    [note, notes],
    [noteMention, mentions],
    [candidateWriteup, writeups],
    [candidateStep, steps],
    [stepSubmission, submissions],
    [assessmentResult, assessments],
    [shareLinkApplication, picks.map((r) => r.pick)],
    [safeguardCheck, checks],
    [onboarding, onboardings],
    [onboardingTask, onboardingTasks],
    [newHireDetails, detailRows],
    [onboardingAnswer, answers],
    [onboardingExtra, extras],
    [committeeFeedback, feedback],
    [applicationVote, votes],
    [message, messages],
    [messageReply, replies],
    [replyAddress, addresses],
    [loggedContact, contacts],
    [interview, interviews],
    [interviewInterviewer, interviewers],
    [interviewSlot, slots],
    [interviewScorecard, scorecards],
    [todayLater, putOff],
    [legalHold, holds],
    [keepInMind, marks],
  ];
  for (const [table, rows] of sets) collectStaff(table, rows, staffIds);
  const staffRows = staffIds.size ? await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, [...staffIds])) : [];
  const staff = new Map(staffRows.map((u) => [u.id, u.name]));
  const ser = (table: PgTable, row: Row, omit?: readonly string[]) => serialize(table, row, staff, omit);

  const roleById = byId(roles);
  const textByDoc = new Map(texts.map((t) => [t.documentId, t]));
  const appOfDoc = new Map(appDocs.map((d) => [d.documentId, d.applicationId]));
  const of = <T extends { applicationId: string }>(rows: T[], applicationId: string) => rows.filter((r) => r.applicationId === applicationId);

  const files: CandidateFile[] = [];
  const documents = docs.map((d) => {
    const text = textByDoc.get(d.id);
    const path = documentPath(d.id, d.fileName);
    const entry: Json = {
      ...ser(document, d),
      removed: d.removedAt !== null,
      applicationId: appOfDoc.get(d.id) ?? null,
      file: path,
      text: text ? ser(documentText, text, ["documentId"]) : null,
    };
    files.push({ documentId: d.id, storageKey: d.storageKey, path, entry });
    return entry;
  });

  const applications = apps.map((a) => {
    const own = versions.get(a.setupVersionId);
    const r = roleById.get(a.roleId);
    return {
      ...ser(application, a),
      role: r ? { id: r.id, title: r.title, status: r.status } : null,
      stage: own ? { id: a.stageId, name: stageLabelText(stageLabel(a.stageId, versionsFor(a.roleId))) } : { id: a.stageId, name: null },
      setupVersion: own?.version ?? null,
      history: of(history, a.id).map((h) => ser(applicationHistory, h, ["applicationId"])),
      notes: of(notes, a.id).map((n) => ser(note, n, ["applicationId"])),
      // Epic 16 story 7: who was named in those notes and replies (`noteId` says which).
      noteMentions: of(mentions, a.id).map((m) => ser(noteMention, m, ["applicationId"])),
      writeup: writeups.find((w) => w.applicationId === a.id) ? ser(candidateWriteup, writeups.find((w) => w.applicationId === a.id)!, ["applicationId"]) : null,
      formAnswers: formAnswers.find((f) => f.applicationId === a.id) ? ser(applicationFormAnswer, formAnswers.find((f) => f.applicationId === a.id)!, ["applicationId"]) : null,
      candidateSteps: of(steps, a.id).map((s) => ({
        ...ser(candidateStep, s, ["applicationId"]),
        submissions: submissions.filter((x) => x.candidateStepId === s.id).map((x) => ser(stepSubmission, x, ["applicationId", "candidateStepId"])),
      })),
      assessmentResults: of(assessments, a.id).map((x) => ser(assessmentResult, x, ["applicationId"])),
      safeguardChecks: of(checks, a.id).map((x) => ser(safeguardCheck, x, ["applicationId"])),
      // Epic 8 stories 8.1 and 8.4: the start date and the checklist (story 8.6 adds the new hire's details).
      onboarding: (() => {
        const o = of(onboardings, a.id)[0];
        return o
          ? {
              ...ser(onboarding, o, ["applicationId"]),
              newHire: detailRows.some((d) => d.onboardingId === o.id)
                ? { ...ser(newHireDetails, detailRows.find((d) => d.onboardingId === o.id)!, ["onboardingId"]), details: openedDetails.get(o.id) ?? null, detailsUnreadable: !openedDetails.get(o.id) }
                : null,
              alsoGiven: extras.filter((x) => x.onboardingId === o.id).map((x) => ser(onboardingExtra, x, ["onboardingId"])),
              quickWords: answers.filter((x) => x.onboardingId === o.id).map((x) => ser(onboardingAnswer, x, ["onboardingId"])),
              tasks: onboardingTasks.filter((t) => t.onboardingId === o.id).map((t) => ser(onboardingTask, t, ["onboardingId"])),
            }
          : null;
      })(),
      ...(withOnboarding ? {} : { onboardingNote: "Left out: whoever downloaded this doesn't manage onboarding." }),
      committeeFeedback: of(feedback, a.id).map((x) => ser(committeeFeedback, x, ["applicationId"])),
      votes: of(votes, a.id).map((x) => ser(applicationVote, x, ["applicationId"])),
      messages: of(messages, a.id).map((x) => ({
        ...ser(message, x, ["applicationId"]),
        attachments: attachments.filter((f) => f.messageId === x.id).map((f) => ser(messageAttachment, f, ["messageId"])),
      })),
      replies: of(replies, a.id).map((x) => ser(messageReply, x, ["applicationId"])),
      // The private address itself is left out: it would let anyone post onto this profile.
      replyAddresses: of(addresses, a.id).map((x) => ser(replyAddress, x, ["applicationId", "token"])),
      loggedContacts: of(contacts, a.id).map((x) => ser(loggedContact, x, ["applicationId"])),
      interviews: of(interviews, a.id).map((x) => ({
        ...ser(interview, x, ["applicationId"]),
        interviewers: interviewers.filter((i) => i.interviewId === x.id).map((i) => ser(interviewInterviewer, i, ["interviewId"])),
        // Story 14.5: the hand-picked times offered ("Only these times"). The none-work note is in the interview's own columns.
        scorecards: scorecards.filter((c) => c.interviewId === x.id).map((c) => ser(interviewScorecard, c, ["interviewId", "applicationId"])),
        slots: slots.filter((i) => i.interviewId === x.id).map((i) => ser(interviewSlot, i, ["interviewId"])),
      })),
      shareLinks: picks.filter((x) => x.pick.applicationId === a.id).map((x) => ({ ...ser(shareLinkApplication, x.pick, ["applicationId"]), label: x.label })),
      personalLinks: of(links, a.id).map((x) => ser(applicantLink, x, ["applicationId"])),
      todayLater: putOff.filter((x) => x.applicationId === a.id).map((x) => ser(todayLater, x, ["applicationId", "subjectId"])),
      documentIds: appDocs.filter((d) => d.applicationId === a.id).map((d) => d.documentId),
    };
  });

  // Review: a role hold's reason can name other people, so a candidate's own export keeps only that the
  // hold exists and when; the whole-system export's roles.json keeps the reason.
  const legalHolds = holds.map((h) => {
    const row = { scope: h.personId ? "person" : "role", ...ser(legalHold, h) };
    if (!h.personId) delete (row as Record<string, unknown>).reason;
    return row;
  });

  return {
    personId: p.id,
    applicationCount: apps.length,
    documentCount: docs.length,
    files,
    data: { person: ser(person, p), applications, documents, legalHolds, keepInMind: marks[0] ? ser(keepInMind, marks[0], ["personId"]) : null },
  };
}
