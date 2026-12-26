// The request email's one-click Confirm or "Doesn't work".

import { eq } from "drizzle-orm";
import { type Actor } from "./index";
import { calendarStateTx } from "./interviews";
import { readConfirmToken } from "@/data/hiring/confirm-token";
import { requiredInterviewersTx, type InterviewAnswer } from "@/data/hiring/interview-answers";
import { offeredInterviewsTx } from "@/data/hiring/interview-offers";
import { application, interview } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { type AnswerOutcome, UUID, answerRequest } from "./interview-answers";

export type TokenAnswer =
  | { kind: "answered"; outcome: AnswerOutcome }
  | { kind: "refused"; reason: "invalid" | "gone" | "passed" | "expired" | "wrong_user" | "forbidden" | "answered" | "failed"; roleId: string | null; applicationId: string | null };

/** True when the token's interview needs everyone's answer (two or more on it), so the link records an answer. */
export async function needsEveryone(interviewId: string): Promise<boolean> {
  if (!UUID.test(interviewId)) return false;
  return getDb().transaction(async (tx) => {
    const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
    if (!found) return false;
    const [offer] = await offeredInterviewsTx(tx, found.applicationId, interviewId);
    if (!offer) return false;
    const calendar = await calendarStateTx(tx);
    const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
    return (await requiredInterviewersTx(tx, offer, ownerId)).length >= 2;
  });
}

/** The email's one-click Confirm or "Doesn't work" for a signed-in staff user. Never called without a session. */
export async function answerWithToken(actor: Actor, token: string, answer: InterviewAnswer, now: Date = new Date()): Promise<TokenAnswer> {
  const claims = await readConfirmToken(token);
  if (!claims) return { kind: "refused", reason: "invalid", roleId: null, applicationId: null };
  const [where] = UUID.test(claims.i)
    ? await getDb().select({ applicationId: interview.applicationId, roleId: application.roleId }).from(interview).innerJoin(application, eq(application.id, interview.applicationId)).where(eq(interview.id, claims.i))
    : [];
  const refuse = (reason: Extract<TokenAnswer, { kind: "refused" }>["reason"]): TokenAnswer => ({ kind: "refused", reason, roleId: where?.roleId ?? null, applicationId: where?.applicationId ?? null });
  if (actor.kind !== "user") return refuse("forbidden");
  if (claims.u !== actor.userId) return refuse("wrong_user");
  if (claims.e <= now.getTime()) return refuse("expired");
  const result = await answerRequest(actor, claims.i, answer, { claims, source: "email" }, now);
  if (result.ok) return { kind: "answered", outcome: result.data };
  const code = result.error.code;
  if (code === "forbidden" || code === "passed" || code === "answered") return refuse(code);
  if (code === "not_requested" || code === "not_found") return refuse("gone");
  return refuse("failed");
}
