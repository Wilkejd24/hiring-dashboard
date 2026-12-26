// The interview times waiting for the signed-in person's own answer.

import { and, eq, exists } from "drizzle-orm";
import { withAccess, type Actor } from "./index";
import { whoMaySeeTx } from "./interview-asks";
import { calendarStateTx } from "./interviews";
import { answersTx, requiredInterviewersTx } from "@/data/hiring/interview-answers";
import { offeredInterviewsTx } from "@/data/hiring/interview-offers";
import { interviewContextTx } from "@/data/hiring/interviews";
import { application, interview, interviewInterviewer, role } from "@/data/hiring/schema";
import { formatChurchWhen } from "@/data/hiring/slots";
import { person } from "@/data/core/schema";
import { type Tx } from "@/data/platform/db";

export type MyAsk = { interviewId: string; applicationId: string; roleId: string; candidateName: string; roleTitle: string; when: string; lengthMinutes: number; backupRound: boolean };

/** E15-REQ-21: the times waiting for the signed-in person's own answer, soonest first (Needs you). */
export async function listMyInterviewAsks(actor: Actor | null, now: Date = new Date()): Promise<MyAsk[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "interview.asks_listed", record: { type: "interview" }, details: (r) => ({ count: r.length }) },
    (tx, a) => myInterviewAsksTx(tx, a.userId, now),
  );
}

/** The same asks inside a caller's transaction (Today reads them with everything else). */
export async function myInterviewAsksTx(tx: Tx, userId: string, now: Date): Promise<MyAsk[]> {
  const calendar = await calendarStateTx(tx);
  // The calendar's owner must confirm even when not listed as an interviewer (the booking is made on their calendar).
  const owns = calendar.connected && calendar.ownerId === userId;
  const listed = exists(tx.select({ id: interviewInterviewer.userId }).from(interviewInterviewer).where(and(eq(interviewInterviewer.interviewId, interview.id), eq(interviewInterviewer.userId, userId))));
  const rows = await tx
    .select({ id: interview.id, applicationId: interview.applicationId, roleId: application.roleId, candidateName: person.name, roleTitle: role.title })
    .from(interview)
    .innerJoin(application, eq(application.id, interview.applicationId))
    .innerJoin(person, eq(person.id, application.personId))
    .innerJoin(role, eq(role.id, application.roleId))
    .where(and(eq(interview.status, "requested"), owns ? undefined : listed))
    .orderBy(interview.requestedStartsAt, interview.id);
  if (rows.length === 0) return [];
  const asks: MyAsk[] = [];
  for (const r of rows) {
    const [offer] = await offeredInterviewsTx(tx, r.applicationId, r.id);
    const context = await interviewContextTx(tx, r.applicationId);
    if (!offer?.requestedStartsAt || !offer.requestedAt || !context || context.outcome || offer.requestedStartsAt.getTime() <= now.getTime()) continue;
    const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
    const required = await requiredInterviewersTx(tx, offer, ownerId);
    if (!required.some((s) => s.id === userId) || required.length < 2 || (await answersTx(tx, r.id, offer.requestedAt)).has(userId)) continue;
    // Epic 16: an owner who isn't listed on a limited role and isn't on its team doesn't see the candidate.
    if ((await whoMaySeeTx(tx, r.applicationId, required.filter((s) => s.id === userId))).length === 0) continue;
    const [full] = await tx.select({ firstDeclinedAt: interview.firstDeclinedAt }).from(interview).where(eq(interview.id, r.id));
    asks.push({
      interviewId: r.id,
      applicationId: r.applicationId,
      roleId: r.roleId,
      candidateName: r.candidateName,
      roleTitle: r.roleTitle,
      when: formatChurchWhen(offer.requestedStartsAt),
      lengthMinutes: offer.lengthMinutes,
      backupRound: Boolean(full?.firstDeclinedAt),
    });
  }
  return asks;
}
