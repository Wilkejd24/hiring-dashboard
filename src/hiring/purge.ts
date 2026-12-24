import { and, asc, count, eq, getTableName, inArray, isNotNull, isNull, lt, notInArray, or, sql, type Column, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { loggedContact, message, messageAttachment, messageReply, replyAddress } from "@/src/comms/schema";
import { churchDate } from "@/src/core/church-date";
import { document, documentText, person } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { futureGoogleEventIdsTx } from "./interviews";
import { APPLICANT_LINK_DAYS_AFTER_OUTCOME, WELCOME_LINK_DAYS_AFTER_START } from "./model";
import { effectivePurgeDateSql, isHeldSql, PURGE_STARTS_ON } from "./retention";
import * as schema from "./schema";

/**
 * The daily purge's database work (story 6.7, E06-REQ-11..14, INV-6, AD-8).
 * Each function takes an open transaction and checks nothing about the
 * caller: `src/access/purge.ts` runs them as the `system` actor, one
 * application per transaction, and records each purge.
 *
 * Due and held come from story 6.6's one clock (`effectivePurgeDateSql`,
 * `isHeldSql`), always over the unaliased `application` and `role` tables.
 * Every foreign key is NO ACTION, so rows go children first; a row this
 * module forgot would make the delete fail and roll the application back,
 * never leave half of it. The guard test checks `PURGE_HANDLED_TABLES`
 * against the live foreign keys.
 */

/** Applications selected per batch; a run takes batch after batch within its time budget. */
export const PURGE_BATCH = 200;

/** Stored files claimed per batch; a run takes batch after batch within its time budget. */
export const STORAGE_DELETE_BATCH = 200;

/** An application the purge could not delete is left alone this many days, then tried again. */
export const PURGE_RETRY_DAYS = 7;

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

/** Deletes the matching rows of `table`; returns how many. */
async function deleteWhere(tx: Tx, table: PgTable, where: SQL | undefined): Promise<number> {
  const deleted = await tx.delete(table).where(where).returning({ one: sql<number>`1` });
  return deleted.length;
}

/** Not set aside: no purge failure within the last `PURGE_RETRY_DAYS` before `now`. */
const notRecentlyFailedSql = (now: Date) => {
  const since = new Date(now.getTime() - PURGE_RETRY_DAYS * 24 * 60 * 60 * 1000);
  return sql`not exists (select 1 from ${schema.purgeFailure} where ${schema.purgeFailure.applicationId} = ${schema.application.id}
    and ${schema.purgeFailure.lastFailedAt} > ${since.toISOString()}::timestamptz)`;
};

const dueSql = (now: Date) => and(sql`${effectivePurgeDateSql} <= ${now.toISOString()}::timestamptz`, sql`not ${isHeldSql}`);

/**
 * E06-REQ-11, 08: applications whose effective purge date is on or before
 * `now` and that no active legal hold covers, oldest date first. Nothing
 * before `PURGE_STARTS_ON`. With `applicationId` and `lock` it re-checks one
 * application under `FOR UPDATE` (the purge's check inside its transaction).
 * The one query the purge selects and re-checks with. Selecting a batch (no
 * `applicationId`) also leaves out applications that failed within
 * `PURGE_RETRY_DAYS`, so failures can never fill every batch.
 */
export async function dueForPurgeTx(
  tx: Tx,
  now: Date,
  opts: { applicationId?: string; lock?: boolean; limit?: number } = {},
): Promise<{ applicationId: string; roleId: string; personId: string }[]> {
  if (now.getTime() < PURGE_STARTS_ON.getTime()) return [];
  const query = tx
    .select({ applicationId: schema.application.id, roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(and(dueSql(now), opts.applicationId ? eq(schema.application.id, opts.applicationId) : notRecentlyFailedSql(now)))
    .orderBy(asc(effectivePurgeDateSql), asc(schema.application.id))
    .limit(opts.limit ?? PURGE_BATCH);
  return opts.lock ? query.for("update", { of: schema.application }) : query;
}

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

/** Rows deleted, by table name, and stored files queued (ids and counts only). */
export type DeletedRows = { rows: Record<string, number>; filesQueued: number };

function addRows(into: DeletedRows, from: DeletedRows): DeletedRows {
  for (const [table, n] of Object.entries(from.rows)) into.rows[table] = (into.rows[table] ?? 0) + n;
  into.filesQueued += from.filesQueued;
  return into;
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

/**
 * E06-REQ-11..13: purges one application in the caller's transaction. Locks
 * its role, the application and its person `FOR UPDATE` (as `placeHoldTx`
 * locks its target, so a hold being placed makes this wait for it), then re-checks due and not held
 * under lock: a hold placed meanwhile wins and the result is null. Then
 * `deleteApplicationDataTx`, `deletePersonIfEmptyTx` and
 * `deleteEndedRoleShareLinksTx`; the role and its setups stay.
 */
export async function purgeApplicationTx(tx: Tx, applicationId: string, now: Date): Promise<PurgedApplication | null> {
  const [app] = await tx
    .select({ roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  // Lock order role, application, person: the order moves (role, application), adding a candidate
  // (role, person) and updateApplicantTx (application, person) already take, so none can deadlock with it.
  await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, app.roleId)).for("update");
  await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.id, applicationId)).for("update");
  await tx.select({ id: person.id }).from(person).where(eq(person.id, app.personId)).for("update");
  const [due] = await dueForPurgeTx(tx, now, { applicationId, lock: true, limit: 1 });
  if (!due) return null;

  const deleted = await deleteApplicationDataTx(tx, applicationId);
  if (!deleted) return null;
  const result: DeletedRows = { rows: deleted.rows, filesQueued: deleted.filesQueued };
  const personResult = await deletePersonIfEmptyTx(tx, app.personId);
  addRows(result, personResult);
  addRows(result, await deleteEndedRoleShareLinksTx(tx, app.roleId));
  return { applicationId, roleId: app.roleId, personId: app.personId, personPurged: personResult.deleted, googleEventIds: deleted.googleEventIds, ...result };
}

/**
 * When the role is Filled or Closed, has no application left and no active
 * legal hold, deletes its share links and their viewers (viewer names are
 * personal data); otherwise deletes nothing. The role itself stays. The
 * caller locks the role `FOR UPDATE` first, so a hold being placed (which
 * locks the role too) is waited for and then seen here.
 */
export async function deleteEndedRoleShareLinksTx(tx: Tx, roleId: string): Promise<DeletedRows> {
  const none: DeletedRows = { rows: {}, filesQueued: 0 };
  const [r] = await tx.select({ status: schema.role.status }).from(schema.role).where(eq(schema.role.id, roleId));
  if (!r || (r.status !== "filled" && r.status !== "closed")) return none;
  const [held] = await tx
    .select({ id: schema.legalHold.id })
    .from(schema.legalHold)
    .where(and(eq(schema.legalHold.roleId, roleId), isNull(schema.legalHold.releasedAt)));
  if (held) return none;
  const [{ left }] = await tx.select({ left: count() }).from(schema.application).where(eq(schema.application.roleId, roleId));
  if (left > 0) return none;
  const links = (await tx.select({ id: schema.shareLink.id }).from(schema.shareLink).where(eq(schema.shareLink.roleId, roleId))).map((l) => l.id);
  if (links.length === 0) return none;
  // No share_link_application can be left: every application of the role is gone.
  const viewers = await deleteWhere(tx, schema.shareLinkViewer, inArray(schema.shareLinkViewer.shareLinkId, links));
  const deleted = await deleteWhere(tx, schema.shareLink, eq(schema.shareLink.roleId, roleId));
  return { rows: { [getTableName(schema.shareLinkViewer)]: viewers, [getTableName(schema.shareLink)]: deleted }, filesQueued: 0 };
}

/**
 * Filled or Closed roles with no application and at least one share link, and
 * no active role hold: their dead links still hold viewer names. Before
 * `PURGE_STARTS_ON`, none.
 */
export async function endedEmptyRolesWithLinksTx(tx: Tx, now: Date): Promise<string[]> {
  if (now.getTime() < PURGE_STARTS_ON.getTime()) return [];
  const rows = await tx
    .select({ id: schema.role.id })
    .from(schema.role)
    .where(
      and(
        inArray(schema.role.status, ["filled", "closed"]),
        sql`not exists (select 1 from ${schema.application} where ${schema.application.roleId} = ${schema.role.id})`,
        sql`exists (select 1 from ${schema.shareLink} where ${schema.shareLink.roleId} = ${schema.role.id})`,
        sql`not exists (select 1 from ${schema.legalHold} where ${schema.legalHold.releasedAt} is null and ${schema.legalHold.roleId} = ${schema.role.id})`,
      ),
    )
    .limit(PURGE_BATCH);
  return rows.map((r) => r.id);
}

/**
 * Deletes an ended, empty role's share links and viewers after locking the
 * role; `deleteEndedRoleShareLinksTx` re-checks status, applications and
 * holds under that lock (a hold placed meanwhile wins: nothing deleted).
 */
export async function purgeEndedRoleShareLinksTx(tx: Tx, roleId: string): Promise<DeletedRows> {
  await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  return deleteEndedRoleShareLinksTx(tx, roleId);
}

/**
 * Deferred from Epic 4: deletes applicant links that can never work again
 * (E04-REQ-18): replaced, or their application decided more than
 * `APPLICANT_LINK_DAYS_AFTER_OUTCOME` days before `now` (or with an outcome
 * and no date). A Hired application with onboarding follows the welcome rule
 * instead (AD-E8-7): its link lives to the end of start date +
 * `WELCOME_LINK_DAYS_AFTER_START` days and dies with a cancelled onboarding.
 * Links of held applications stay. Returns how many.
 */
export async function pruneApplicantLinksTx(tx: Tx, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - APPLICANT_LINK_DAYS_AFTER_OUTCOME * 24 * 60 * 60 * 1000);
  const today = churchDate(now);
  const hiredWithOnboarding = sql`(${schema.application.outcome} = 'hired' and exists (select 1 from ${schema.onboarding} o where o.application_id = ${schema.application.id}))`;
  const onboardingEnded = sql`exists (select 1 from ${schema.onboarding} o where o.application_id = ${schema.application.id} and (o.status = 'cancelled' or o.start_date + ${WELCOME_LINK_DAYS_AFTER_START}::int < ${today}::date))`;
  const dead = tx
    .select({ id: schema.applicantLink.id })
    .from(schema.applicantLink)
    .innerJoin(schema.application, eq(schema.application.id, schema.applicantLink.applicationId))
    .where(
      and(
        or(
          isNotNull(schema.applicantLink.replacedAt),
          and(hiredWithOnboarding, onboardingEnded),
          and(
            isNotNull(schema.application.outcome),
            sql`not ${hiredWithOnboarding}`,
            or(isNull(schema.application.decidedAt), lt(schema.application.decidedAt, cutoff)),
          ),
        ),
        sql`not ${isHeldSql}`,
      ),
    );
  return deleteWhere(tx, schema.applicantLink, inArray(schema.applicantLink.id, dead));
}

/**
 * E06-REQ-15a: stored files waiting to be deleted, fewest attempts first then
 * oldest (a key that keeps failing never holds the head of the queue),
 * leaving out `skip` (keys this run already tried). Deleting one twice is harmless.
 */
export async function claimStorageDeletionsTx(tx: Tx, limit: number = STORAGE_DELETE_BATCH, skip: string[] = []): Promise<string[]> {
  const rows = await tx
    .select({ storageKey: schema.storageDeletion.storageKey })
    .from(schema.storageDeletion)
    .where(skip.length > 0 ? notInArray(schema.storageDeletion.storageKey, skip) : undefined)
    .orderBy(asc(schema.storageDeletion.attempts), asc(schema.storageDeletion.queuedAt), asc(schema.storageDeletion.storageKey))
    .limit(limit);
  return rows.map((r) => r.storageKey);
}

/** The stored file is gone: drop it from the queue. */
export async function storageDeletedTx(tx: Tx, storageKey: string): Promise<void> {
  await tx.delete(schema.storageDeletion).where(eq(schema.storageDeletion.storageKey, storageKey));
}

const SAFE_ERROR_CODE = /^[A-Za-z0-9_]{1,60}$/;

/** E06-REQ-15a: the delete failed; keep it queued with one more attempt and the error's code only. */
export async function storageDeleteFailedTx(tx: Tx, storageKey: string, errorCode: string): Promise<void> {
  await tx
    .update(schema.storageDeletion)
    .set({ attempts: sql`${schema.storageDeletion.attempts} + 1`, lastErrorCode: SAFE_ERROR_CODE.test(errorCode) ? errorCode : "unknown" })
    .where(eq(schema.storageDeletion.storageKey, storageKey));
}

/** How many stored files are waiting to be deleted. */
export async function pendingStorageDeletionsTx(tx: Tx): Promise<number> {
  const [{ n }] = await tx.select({ n: count() }).from(schema.storageDeletion);
  return n;
}

/**
 * Records that purging `applicationId` failed at `now` (its own transaction,
 * after the purge's rolled back), with the error's code only. The selection
 * leaves it alone for `PURGE_RETRY_DAYS`. Nothing when the application is gone.
 */
export async function recordPurgeFailureTx(tx: Tx, applicationId: string, now: Date, errorCode: string): Promise<void> {
  const code = SAFE_ERROR_CODE.test(errorCode) ? errorCode : "unknown";
  const [exists] = await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.id, applicationId));
  if (!exists) return;
  await tx
    .insert(schema.purgeFailure)
    .values({ applicationId, failures: 1, lastFailedAt: now, lastErrorCode: code })
    .onConflictDoUpdate({
      target: schema.purgeFailure.applicationId,
      set: { failures: sql`${schema.purgeFailure.failures} + 1`, lastFailedAt: now, lastErrorCode: code },
    });
}

/** One run's counts (no personal data). */
export type PurgeRunCounts = {
  applicationsPurged: number;
  applicationsSkipped: number;
  applicationsFailed: number;
  peoplePurged: number;
  documentsPurged: number;
  filesDeleted: number;
  filesPending: number;
  applicantLinksPruned: number;
  shareLinksPurged: number;
};

export type PurgeRunRow = PurgeRunCounts & { id: string; startedAt: Date; finishedAt: Date };

export async function saveRunTx(tx: Tx, run: PurgeRunRow): Promise<void> {
  await tx.insert(schema.purgeRun).values(run);
}

/** The latest purge run, or null when none has run. */
export async function lastRunTx(tx: Tx): Promise<PurgeRunRow | null> {
  const [row] = await tx.select().from(schema.purgeRun).orderBy(sql`${schema.purgeRun.finishedAt} desc`).limit(1);
  return row ?? null;
}
