import { and, eq } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { staffByIdsTx, type StaffChoice } from "./interview-staff";
import * as schema from "./schema";

/**
 * Story 15.3 (everyone confirms): who must answer a requested time and what they have answered. With one
 * person on the interview nothing changes (staff Confirm books); with two or more, it books only when each
 * of them has confirmed the current request. An answer is tied to the request (`requestedAt`) it was given
 * for, so it never counts for a changed request or for the backup round.
 */

export type InterviewAnswer = "confirmed" | "declined";

/** The people who must confirm: the interviewers and the calendar's owner (who the booking is made for), less deactivated users and anyone without hiring access (who couldn't answer). */
export async function requiredInterviewersTx(tx: Tx, offer: { interviewerIds: string[]; scheduledBy: string }, ownerId: string): Promise<StaffChoice[]> {
  const ids = [...new Set([...offer.interviewerIds, ownerId])];
  const active = new Set((await staffByIdsTx(tx, ids, { activeOnly: true })).map((s) => s.id));
  return (await staffByIdsTx(tx, ids))
    .filter((s) => s.hiring && (active.has(s.id) || s.id === ownerId || s.id === offer.scheduledBy))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The answers to the request made at `requestedAt`, by user id. Older answers are not returned. */
export async function answersTx(tx: Tx, interviewId: string, requestedAt: Date): Promise<Map<string, InterviewAnswer>> {
  const rows = await tx
    .select({ userId: schema.interviewInterviewer.userId, answer: schema.interviewInterviewer.answer })
    .from(schema.interviewInterviewer)
    .where(and(eq(schema.interviewInterviewer.interviewId, interviewId), eq(schema.interviewInterviewer.answeredRequest, requestedAt)));
  return new Map(rows.flatMap((r) => (r.answer ? [[r.userId, r.answer] as const] : [])));
}
