// Deletes one application, its documents and, when nothing is left, the person.

import { and, count, eq, getTableName, inArray, isNotNull, sql, type Column } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { loggedContact, message, messageAttachment, messageReply, replyAddress } from "@/data/comms/schema";
import { document, documentText, person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { futureGoogleEventIdsTx } from "./interviews";
import * as schema from "./schema";
import { deleteWhere, type DeletedRows, addRows } from "./purge-rows";

/**
 * The rows holding one application's data, deleted in this order (children
 * before parents) before the application itself. `step_submission` goes
 * before `candidate_step` (its foreign key), and `assessment_result` and
 * `application_document` before their documents.
 */
const APPLICATION_ROWS: ReadonlyArray<readonly [PgTable, Column]> = [
  [schema.purgeFailure, schema.purgeFailure.applicationId],
  [schema.shareLinkApplication, schema.shareLinkApplication.applicationId],
  [schema.applicationHistory, schema.applicationHistory.applicationId],
  // Epic 16 story 7: mentions before the notes and replies they are in.
  [schema.noteMention, schema.noteMention.applicationId],
  [schema.note, schema.note.applicationId],
  [schema.candidateWriteup, schema.candidateWriteup.applicationId],
  [schema.committeeFeedback, schema.committeeFeedback.applicationId],
  [schema.applicationVote, schema.applicationVote.applicationId],
  [schema.applicantLink, schema.applicantLink.applicationId],
  [message, message.applicationId],
  [loggedContact, loggedContact.applicationId],
  [schema.safeguardCheck, schema.safeguardCheck.applicationId],
  [schema.applicationFormAnswer, schema.applicationFormAnswer.applicationId],
  [schema.stepSubmission, schema.stepSubmission.applicationId],
  // Epic 16: the emailed replies and the private reply addresses.
  [messageReply, messageReply.applicationId],
  [replyAddress, replyAddress.applicationId],
  [schema.candidateStep, schema.candidateStep.applicationId],
  [schema.assessmentResult, schema.assessmentResult.applicationId],
  [schema.applicationDocument, schema.applicationDocument.applicationId],
  // Epic 8 (AD-E8-5): children of onboarding go above this row as later stories add them.
  [schema.onboarding, schema.onboarding.applicationId],
  // Epic 14 (E14-REQ-19): an application's interviews (their interviewers go first, see `deleteApplicationDataTx`).
  // Epic 16 story 5: scorecards before the interviews they are for.
  [schema.interviewScorecard, schema.interviewScorecard.applicationId],
  [schema.interview, schema.interview.applicationId],
  // Story 18.1: who put this candidate off until morning.
  [schema.todayLater, schema.todayLater.applicationId],
];

/**
 * Every table the purge deletes from. The guard test fails when a table
 * referencing `application`, `person`, `document` or `share_link` (directly
 * or through another table) is missing here.
 */
export const PURGE_HANDLED_TABLES: readonly string[] = [
  ...APPLICATION_ROWS.map(([table]) => getTableName(table)),
  // Epic 8 (AD-E8-5): rows keyed by the onboarding, not the application; deleted before `onboarding` (see `purgeApplicationTx`).
  getTableName(schema.onboardingTask),
  getTableName(schema.newHireDetails),
  getTableName(schema.onboardingAnswer),
  getTableName(schema.onboardingExtra),
  // Epic 16: rows keyed by the message, deleted before `message`.
  getTableName(messageAttachment),
  // Epic 14: rows keyed by the interview, deleted before `interview`.
  getTableName(schema.interviewInterviewer),
  getTableName(schema.interviewSlot),
  getTableName(schema.application),
  getTableName(documentText),
  getTableName(document),
  getTableName(schema.legalHold),
  // Epic 16: the keep-in-mind mark, deleted with the person.
  getTableName(schema.keepInMind),
  getTableName(person),
  getTableName(schema.shareLinkViewer),
  getTableName(schema.shareLink),
];

/** What one application's purge deleted: ids and counts only (E06-REQ-14). */
export type PurgedApplication = {
  applicationId: string;
  roleId: string;
  personId: string;
  personPurged: boolean;
  /** Rows deleted, by table name. */
  rows: Record<string, number>;
  /** Stored files queued for deletion. */
  filesQueued: number;
  /** Epic 14 (E14-REQ-19): Google event ids of interviews that had not happened yet; the caller deletes them after commit. Never audited. */
  googleEventIds: string[];
};

/** Queues the documents' stored files and deletes their text and rows. Returns counts. The purge and "Erase for good" use it. */
export async function deleteDocumentsTx(tx: Tx, documentIds: string[]): Promise<{ texts: number; documents: number; filesQueued: number }> {
  if (documentIds.length === 0) return { texts: 0, documents: 0, filesQueued: 0 };
  const keys = await tx.select({ storageKey: document.storageKey }).from(document).where(inArray(document.id, documentIds));
  if (keys.length > 0) {
    await tx
      .insert(schema.storageDeletion)
      .values(keys.map((k) => ({ storageKey: k.storageKey })))
      .onConflictDoNothing();
  }
  const texts = await deleteWhere(tx, documentText, inArray(documentText.documentId, documentIds));
  const documents = await deleteWhere(tx, document, inArray(document.id, documentIds));
  return { texts, documents, filesQueued: keys.length };
}

async function documentsDeleted(tx: Tx, documentIds: string[]): Promise<DeletedRows> {
  const docs = await deleteDocumentsTx(tx, documentIds);
  return { rows: { [getTableName(documentText)]: docs.texts, [getTableName(document)]: docs.documents }, filesQueued: docs.filesQueued };
}

/**
 * E06-REQ-12: deletes one application and every row holding its data,
 * children first, plus the documents it used that no remaining application
 * links or reports (their text and rows; their stored files queued in
 * `storage_deletion`). Checks nothing (no due, hold or permission check, no
 * lock): callers do that first (the purge; story 6.11's "Delete permanently").
 * The person, the role and its share links stay: see `deletePersonIfEmptyTx`
 * and `deleteEndedRoleShareLinksTx`. Null when the application is unknown.
 */
export async function deleteApplicationDataTx(
  tx: Tx,
  applicationId: string,
): Promise<(DeletedRows & { roleId: string; personId: string; googleEventIds: string[] }) | null> {
  const [app] = await tx
    .select({ roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const result: DeletedRows = { rows: {}, filesQueued: 0 };

  // The documents this application uses, before their links go.
  const linked = await tx
    .select({ id: schema.applicationDocument.documentId })
    .from(schema.applicationDocument)
    .where(eq(schema.applicationDocument.applicationId, applicationId));
  const reported = await tx
    .select({ id: schema.assessmentResult.documentId })
    .from(schema.assessmentResult)
    .where(and(eq(schema.assessmentResult.applicationId, applicationId), isNotNull(schema.assessmentResult.documentId)));
  const usedDocumentIds = [...new Set([...linked, ...reported].map((d) => d.id).filter((id): id is string => id !== null))];

  // Epic 14: the Google events still to come are read before their rows go; interviewers before interviews.
  const googleEventIds = await futureGoogleEventIdsTx(tx, [applicationId], new Date());
  result.rows[getTableName(schema.interviewSlot)] = await deleteWhere(
    tx,
    schema.interviewSlot,
    inArray(schema.interviewSlot.interviewId, tx.select({ id: schema.interview.id }).from(schema.interview).where(eq(schema.interview.applicationId, applicationId))),
  );
  result.rows[getTableName(schema.interviewInterviewer)] = await deleteWhere(
    tx,
    schema.interviewInterviewer,
    inArray(schema.interviewInterviewer.interviewId, tx.select({ id: schema.interview.id }).from(schema.interview).where(eq(schema.interview.applicationId, applicationId))),
  );

  // Children of onboarding go first (AD-E8-5); `onboarding` itself is in APPLICATION_ROWS. Details before tasks.
  result.rows[getTableName(schema.newHireDetails)] = await deleteWhere(
    tx,
    schema.newHireDetails,
    inArray(schema.newHireDetails.onboardingId, tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId))),
  );
  result.rows[getTableName(schema.onboardingAnswer)] = await deleteWhere(
    tx,
    schema.onboardingAnswer,
    inArray(schema.onboardingAnswer.onboardingId, tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId))),
  );
  // Story 26.10: only the lines still waiting for an account. Lines moved to a staff member's record stay.
  result.rows[getTableName(schema.onboardingExtra)] = await deleteWhere(
    tx,
    schema.onboardingExtra,
    inArray(schema.onboardingExtra.onboardingId, tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId))),
  );
  result.rows[getTableName(schema.onboardingTask)] = await deleteWhere(
    tx,
    schema.onboardingTask,
    inArray(schema.onboardingTask.onboardingId, tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId))),
  );
  result.rows[getTableName(messageAttachment)] = await deleteWhere(
    tx,
    messageAttachment,
    inArray(messageAttachment.messageId, tx.select({ id: message.id }).from(message).where(eq(message.applicationId, applicationId))),
  );
  for (const [table, column] of APPLICATION_ROWS) result.rows[getTableName(table)] = await deleteWhere(tx, table, eq(column, applicationId));
  result.rows[getTableName(schema.application)] = await deleteWhere(tx, schema.application, eq(schema.application.id, applicationId));

  let documentIds: string[] = [];
  if (usedDocumentIds.length > 0) {
    // Only the documents no remaining application links or reports.
    const stillUsed = await tx
      .select({ id: schema.applicationDocument.documentId })
      .from(schema.applicationDocument)
      .where(inArray(schema.applicationDocument.documentId, usedDocumentIds))
      .union(
        tx
          .select({ id: sql<string>`${schema.assessmentResult.documentId}` })
          .from(schema.assessmentResult)
          .where(inArray(schema.assessmentResult.documentId, usedDocumentIds)),
      );
    const keep = new Set(stillUsed.map((d) => d.id));
    documentIds = usedDocumentIds.filter((id) => !keep.has(id));
  }
  addRows(result, await documentsDeleted(tx, documentIds));
  return { ...result, roleId: app.roleId, personId: app.personId, googleEventIds };
}

/**
 * E06-REQ-13: when the person has no application left, deletes all their
 * remaining documents (text, rows; stored files queued), their released legal
 * holds and the person. An active hold is never deleted: one left makes the
 * person's delete fail, rolling back the caller's transaction (fail safe), so
 * callers refuse held people first. `deleted` is false, with nothing deleted,
 * while an application remains or the person is unknown.
 */
export async function deletePersonIfEmptyTx(tx: Tx, personId: string): Promise<DeletedRows & { deleted: boolean }> {
  const nothing = { rows: {}, filesQueued: 0, deleted: false };
  const [{ remaining }] = await tx.select({ remaining: count() }).from(schema.application).where(eq(schema.application.personId, personId));
  if (remaining > 0) return nothing;
  const [found] = await tx.select({ id: person.id }).from(person).where(eq(person.id, personId));
  if (!found) return nothing;
  const all = await tx.select({ id: document.id }).from(document).where(eq(document.personId, personId));
  const result = await documentsDeleted(
    tx,
    all.map((d) => d.id),
  );
  result.rows[getTableName(schema.legalHold)] = await deleteWhere(
    tx,
    schema.legalHold,
    and(eq(schema.legalHold.personId, personId), isNotNull(schema.legalHold.releasedAt)),
  );
  result.rows[getTableName(schema.keepInMind)] = await deleteWhere(tx, schema.keepInMind, eq(schema.keepInMind.personId, personId));
  result.rows[getTableName(person)] = await deleteWhere(tx, person, eq(person.id, personId));
  return { ...result, deleted: true };
}
