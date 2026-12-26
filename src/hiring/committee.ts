import { asc, desc, eq, inArray } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import {
  FEEDBACK_BODY_MAX,
  FEEDBACK_SOURCE_MAX,
  VOTE_CORRECTION_REASON_MAX,
  VOTE_NOTE_MAX,
  VOTE_OUTCOMES_BY_BODY,
  voteBodies,
  voteOutcomes,
  type CurrentVotes,
  type VoteBody,
  type VoteOutcome,
} from "./vote-model";
import * as schema from "./schema";

/**
 * Committee feedback and the committee and consistory votes (E03-REQ-37..50,
 * AD-29, story 3.4). Each `…Tx` operation takes an open transaction and checks
 * no app-role permission: callers reach them through `src/access/committee.ts`.
 * Each write appends its history entry in the same transaction (AD-15); the
 * entries hold ids and enum values only, never feedback text, sources, notes or
 * reasons (AD-30). Votes are append-only: a correction is a new row, and the
 * newest row per body is the current vote. No vote changes the application's
 * stage or outcome: the profile only offers the matching move (E03-REQ-47).
 * Dates are church calendar dates (`YYYY-MM-DD`, America/Chicago).
 */

export const feedbackIdSchema = z.uuid();

export const FUTURE_DATE = "Choose today or an earlier date.";
export const FEEDBACK_BODY_REQUIRED = "Write what the committee said.";
export const FEEDBACK_BODY_TOO_LONG = "Keep the feedback to 5,000 characters or fewer.";
export const FEEDBACK_SOURCE_REQUIRED = "Say who the feedback came from.";
export const FEEDBACK_SOURCE_TOO_LONG = "Keep “From” to 120 characters or fewer.";
export const VOTE_NOTE_TOO_LONG = "Keep the note to 2,000 characters or fewer.";
export const CORRECTION_REASON_REQUIRED = "Give a reason for the correction.";
export const CORRECTION_REASON_TOO_LONG = "Keep the reason to 500 characters or fewer.";
export const CONSISTORY_NEEDS_COMMITTEE = "Record a Recommended committee vote before the consistory vote.";
export const CORRECT_CONSISTORY_FIRST = "Correct the consistory vote first.";
export const VOTE_ON_ENDED = "This application has ended, so no vote can be recorded on it.";

/** E03-REQ-37, 39, 40: what the feedback form sends. Trimmed at the ends; line breaks inside are kept. */
export const feedbackSchema = z.object({
  receivedOn: z.iso.date({ error: "Choose the date the feedback was received." }),
  source: z
    .string({ error: FEEDBACK_SOURCE_REQUIRED })
    .trim()
    .min(1, { error: FEEDBACK_SOURCE_REQUIRED })
    .max(FEEDBACK_SOURCE_MAX, { error: FEEDBACK_SOURCE_TOO_LONG }),
  body: z
    .string({ error: FEEDBACK_BODY_REQUIRED })
    .trim()
    .min(1, { error: FEEDBACK_BODY_REQUIRED })
    .max(FEEDBACK_BODY_MAX, { error: FEEDBACK_BODY_TOO_LONG }),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;

/** A blank optional text is null. */
const optionalText = (max: number, message: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string({ error: message }).max(max, { error: message }).nullable(),
  );

/** E03-REQ-42, 43, 45, 46, 50: what the vote form sends. The outcome must belong to the body. */
export const voteSchema = z
  .object({
    body: z.enum(voteBodies, { error: "Choose the committee or the consistory." }),
    outcome: z.enum(voteOutcomes, { error: "Choose the outcome." }),
    decidedOn: z.iso.date({ error: "Choose the date of the vote." }),
    note: optionalText(VOTE_NOTE_MAX, VOTE_NOTE_TOO_LONG),
    correctionReason: optionalText(VOTE_CORRECTION_REASON_MAX, CORRECTION_REASON_TOO_LONG),
  })
  .refine((v) => VOTE_OUTCOMES_BY_BODY[v.body].includes(v.outcome), { error: "Choose the outcome.", path: ["outcome"] });
export type VoteInput = z.infer<typeof voteSchema>;

function refuseFutureDate(field: string, isoDate: string, now: Date) {
  if (isoDate > churchDate(now)) throw new HiringInputError("invalid_input", FUTURE_DATE, { [field]: FUTURE_DATE });
}

/** The application row, locked for the change. Null when unknown. */
async function lockApplicationTx(tx: Tx, applicationId: string) {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId, outcome: schema.application.outcome })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  return app ?? null;
}

// ---------------------------------------------------------------------------
// Committee feedback

export type FeedbackRecorded = { feedbackId: string; applicationId: string; roleId: string; receivedOn: string };

/**
 * E03-REQ-37, 39, 40: saves feedback on the application (an ended one too)
 * and appends `committee_feedback_added`. A date after today in the church's
 * time zone is refused. Null when the application is unknown.
 */
export async function recordFeedbackTx(
  tx: Tx,
  applicationId: string,
  userId: string,
  input: FeedbackInput,
  now: Date = new Date(),
): Promise<FeedbackRecorded | null> {
  refuseFutureDate("receivedOn", input.receivedOn, now);
  const app = await lockApplicationTx(tx, applicationId);
  if (!app) return null;
  const feedbackId = uuidv7();
  await tx.insert(schema.committeeFeedback).values({
    id: feedbackId,
    applicationId,
    receivedOn: input.receivedOn,
    source: input.source,
    body: input.body,
    recordedBy: userId,
    recordedAt: now,
    updatedBy: userId,
    updatedAt: now,
  });
  await appendHistoryTx(tx, { applicationId, actorUserId: userId, kind: "committee_feedback_added", subjectId: feedbackId });
  return { feedbackId, applicationId, roleId: app.roleId, receivedOn: input.receivedOn };
}

export type FeedbackEdit = FeedbackRecorded & { changed: boolean };

/**
 * E03-REQ-41: replaces an entry's date, source and text and appends
 * `committee_feedback_added` with `from_value 'edited'`. The same values change
 * nothing. Null when the entry is unknown.
 */
export async function editFeedbackTx(
  tx: Tx,
  feedbackId: string,
  userId: string,
  input: FeedbackInput,
  now: Date = new Date(),
): Promise<FeedbackEdit | null> {
  if (!feedbackIdSchema.safeParse(feedbackId).success) return null;
  refuseFutureDate("receivedOn", input.receivedOn, now);
  const [found] = await tx
    .select({
      applicationId: schema.committeeFeedback.applicationId,
      receivedOn: schema.committeeFeedback.receivedOn,
      source: schema.committeeFeedback.source,
      body: schema.committeeFeedback.body,
      roleId: schema.application.roleId,
    })
    .from(schema.committeeFeedback)
    .innerJoin(schema.application, eq(schema.application.id, schema.committeeFeedback.applicationId))
    .where(eq(schema.committeeFeedback.id, feedbackId))
    .for("update", { of: schema.committeeFeedback });
  if (!found) return null;
  const result = { feedbackId, applicationId: found.applicationId, roleId: found.roleId, receivedOn: input.receivedOn };
  if (found.receivedOn === input.receivedOn && found.source === input.source && found.body === input.body) {
    return { ...result, changed: false };
  }
  await tx
    .update(schema.committeeFeedback)
    .set({ receivedOn: input.receivedOn, source: input.source, body: input.body, updatedBy: userId, updatedAt: now })
    .where(eq(schema.committeeFeedback.id, feedbackId));
  await appendHistoryTx(tx, {
    applicationId: found.applicationId,
    actorUserId: userId,
    kind: "committee_feedback_added",
    fromValue: "edited",
    subjectId: feedbackId,
  });
  return { ...result, changed: true };
}

/** One feedback entry as the profile shows it (E03-REQ-38). */
export type FeedbackItem = {
  id: string;
  receivedOn: string;
  source: string;
  body: string;
  recordedByName: string;
  recordedAt: Date;
  updatedByName: string;
  updatedAt: Date;
  edited: boolean;
};

/** E03-REQ-38: every feedback entry on the application, newest date first. */
export async function listFeedbackTx(tx: Tx, applicationId: string): Promise<FeedbackItem[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  const rows = await tx
    .select({
      id: schema.committeeFeedback.id,
      receivedOn: schema.committeeFeedback.receivedOn,
      source: schema.committeeFeedback.source,
      body: schema.committeeFeedback.body,
      recordedBy: schema.committeeFeedback.recordedBy,
      recordedAt: schema.committeeFeedback.recordedAt,
      updatedBy: schema.committeeFeedback.updatedBy,
      updatedAt: schema.committeeFeedback.updatedAt,
    })
    .from(schema.committeeFeedback)
    .where(eq(schema.committeeFeedback.applicationId, applicationId))
    .orderBy(desc(schema.committeeFeedback.receivedOn), desc(schema.committeeFeedback.recordedAt), desc(schema.committeeFeedback.id));
  const names = await userNamesTx(tx, rows.flatMap((r) => [r.recordedBy, r.updatedBy]));
  return rows.map((r) => ({
    id: r.id,
    receivedOn: r.receivedOn,
    source: r.source,
    body: r.body,
    recordedByName: names.get(r.recordedBy) ?? "Someone",
    recordedAt: r.recordedAt,
    updatedByName: names.get(r.updatedBy) ?? "Someone",
    updatedAt: r.updatedAt,
    edited: r.updatedAt.getTime() > r.recordedAt.getTime(),
  }));
}

async function userNamesTx(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

// ---------------------------------------------------------------------------
// Votes

/** One vote row as the profile shows it. */
export type VoteItem = {
  id: string;
  body: VoteBody;
  outcome: VoteOutcome;
  decidedOn: string;
  note: string | null;
  correctionReason: string | null;
  recordedByName: string;
  recordedAt: Date;
  /** Recorded while the application was already Hired. */
  enteredAfterHire: boolean;
};

/** E03-REQ-45, 48: the current vote per body (newest row) and every row, newest first. */
export type ApplicationVotes = { committee: VoteItem | null; consistory: VoteItem | null; entries: VoteItem[] };

/** AD-29: the newest row per body; rows must be newest first. */
function currentOf<T extends { body: VoteBody }>(rows: T[]): Record<VoteBody, T | null> {
  return {
    committee: rows.find((r) => r.body === "committee") ?? null,
    consistory: rows.find((r) => r.body === "consistory") ?? null,
  };
}

const newestFirst = [desc(schema.applicationVote.recordedAt), desc(schema.applicationVote.id)];

/** E03-REQ-48: the application's votes, current per body and all entries. */
export async function listVotesTx(tx: Tx, applicationId: string): Promise<ApplicationVotes> {
  if (!applicationIdSchema.safeParse(applicationId).success) return { committee: null, consistory: null, entries: [] };
  const rows = await tx
    .select({
      id: schema.applicationVote.id,
      body: schema.applicationVote.body,
      outcome: schema.applicationVote.outcome,
      decidedOn: schema.applicationVote.decidedOn,
      note: schema.applicationVote.note,
      correctionReason: schema.applicationVote.correctionReason,
      recordedBy: schema.applicationVote.recordedBy,
      recordedAt: schema.applicationVote.recordedAt,
      enteredAfterHire: schema.applicationVote.enteredAfterHire,
    })
    .from(schema.applicationVote)
    .where(eq(schema.applicationVote.applicationId, applicationId))
    .orderBy(...newestFirst);
  const names = await userNamesTx(tx, rows.map((r) => r.recordedBy));
  const entries: VoteItem[] = rows.map(({ recordedBy, ...r }) => ({ ...r, recordedByName: names.get(recordedBy) ?? "Someone" }));
  return { ...currentOf(entries), entries };
}

/** AD-29: the current vote per body (outcome and date only). */
export async function currentVotesTx(tx: Tx, applicationId: string): Promise<CurrentVotes> {
  if (!applicationIdSchema.safeParse(applicationId).success) return { committee: null, consistory: null };
  const rows = await tx
    .select({ body: schema.applicationVote.body, outcome: schema.applicationVote.outcome, decidedOn: schema.applicationVote.decidedOn })
    .from(schema.applicationVote)
    .where(eq(schema.applicationVote.applicationId, applicationId))
    .orderBy(...newestFirst);
  const current = currentOf(rows);
  const pick = (v: (typeof rows)[number] | null) => (v ? { outcome: v.outcome, decidedOn: v.decidedOn } : null);
  return { committee: pick(current.committee), consistory: pick(current.consistory) };
}

/** E03-REQ-48: the current votes of every application in the role (or roles) that has any, by application id. */
export async function votesByApplicationTx(tx: Tx, roleId: string | readonly string[]): Promise<Map<string, CurrentVotes>> {
  const roleIds = typeof roleId === "string" ? [roleId] : [...roleId];
  if (roleIds.length === 0) return new Map();
  const rows = await tx
    .select({
      applicationId: schema.applicationVote.applicationId,
      body: schema.applicationVote.body,
      outcome: schema.applicationVote.outcome,
      decidedOn: schema.applicationVote.decidedOn,
    })
    .from(schema.applicationVote)
    .innerJoin(schema.application, eq(schema.application.id, schema.applicationVote.applicationId))
    .where(inArray(schema.application.roleId, roleIds))
    .orderBy(asc(schema.applicationVote.applicationId), ...newestFirst);
  const result = new Map<string, CurrentVotes>();
  for (const r of rows) {
    const votes = result.get(r.applicationId) ?? { committee: null, consistory: null };
    // Newest first within each application: the first row per body is current.
    if (!votes[r.body]) votes[r.body] = { outcome: r.outcome, decidedOn: r.decidedOn };
    result.set(r.applicationId, votes);
  }
  return result;
}

export type VoteRecorded = {
  voteId: string;
  applicationId: string;
  roleId: string;
  body: VoteBody;
  outcome: VoteOutcome;
  decidedOn: string;
  /** True when this vote corrects an earlier one of the same body. */
  corrected: boolean;
  /** The current outcome it replaced (corrections only). */
  previousOutcome: VoteOutcome | null;
};

/**
 * E03-REQ-42..50: appends a vote. A body that already has a vote is a
 * correction and needs a reason (E03-REQ-45). Refused, with nothing written:
 * a date after today (church time zone); a Declined or Withdrew application;
 * a consistory vote without a current
 * Recommended committee vote (E03-REQ-44); a committee correction to Declined
 * while a consistory vote exists ("Correct the consistory vote first.").
 * History `vote_recorded` or `vote_corrected` with the outcome (and the
 * previous one). A vote on a Hired application is allowed, so the record can
 * be completed after the hire (hiring manager, 2026-12-15), and is stored as
 * `entered_after_hire`. Null when the application is unknown.
 */
export async function recordVoteTx(
  tx: Tx,
  applicationId: string,
  userId: string,
  input: VoteInput,
  now: Date = new Date(),
): Promise<VoteRecorded | null> {
  refuseFutureDate("decidedOn", input.decidedOn, now);
  // The application lock serialises votes on one application, so "current" is read once and stays true.
  const app = await lockApplicationTx(tx, applicationId);
  if (!app) return null;
  if (app.outcome === "declined" || app.outcome === "withdrew") throw new HiringInputError("application_ended", VOTE_ON_ENDED);
  const current = await currentVotesTx(tx, applicationId);
  const previous = current[input.body];
  if (previous && !input.correctionReason) {
    throw new HiringInputError("invalid_input", CORRECTION_REASON_REQUIRED, { correctionReason: CORRECTION_REASON_REQUIRED });
  }
  if (input.body === "consistory" && current.committee?.outcome !== "recommended") {
    throw new HiringInputError("committee_vote_needed", CONSISTORY_NEEDS_COMMITTEE);
  }
  if (input.body === "committee" && input.outcome === "declined" && current.consistory) {
    throw new HiringInputError("consistory_vote_exists", CORRECT_CONSISTORY_FIRST);
  }

  const voteId = uuidv7();
  await tx.insert(schema.applicationVote).values({
    id: voteId,
    applicationId,
    body: input.body,
    outcome: input.outcome,
    decidedOn: input.decidedOn,
    note: input.note,
    // A first vote carries no correction reason.
    correctionReason: previous ? input.correctionReason : null,
    recordedBy: userId,
    recordedAt: now,
    enteredAfterHire: app.outcome === "hired",
  });
  await appendHistoryTx(tx, {
    applicationId,
    actorUserId: userId,
    kind: previous ? "vote_corrected" : "vote_recorded",
    fromValue: previous?.outcome ?? null,
    toValue: input.outcome,
    subjectId: voteId,
  });
  return {
    voteId,
    applicationId,
    roleId: app.roleId,
    body: input.body,
    outcome: input.outcome,
    decidedOn: input.decidedOn,
    corrected: previous !== null,
    previousOutcome: previous?.outcome ?? null,
  };
}
