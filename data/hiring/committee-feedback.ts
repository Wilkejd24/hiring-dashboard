// Saves, edits and lists the committee's feedback on an application.

import { desc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { appendHistoryTx } from "./history";
import { FEEDBACK_BODY_MAX, FEEDBACK_SOURCE_MAX } from "./vote-model";
import * as schema from "./schema";
import { refuseFutureDate, lockApplicationTx } from "./committee-record-rules";
import { userNamesTx } from "./user-names";

export const feedbackIdSchema = z.uuid();

export const FEEDBACK_BODY_REQUIRED = "Write what the committee said.";
export const FEEDBACK_BODY_TOO_LONG = "Keep the feedback to 5,000 characters or fewer.";
export const FEEDBACK_SOURCE_REQUIRED = "Say who the feedback came from.";
export const FEEDBACK_SOURCE_TOO_LONG = "Keep “From” to 120 characters or fewer.";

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
