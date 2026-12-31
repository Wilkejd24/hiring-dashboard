import { and, eq, gte, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { isId } from "@/data/core/ids";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { auditEvent } from "@/data/core/schema";
import { assembleBrief, briefInput, cleanQuestions, nextQuestions, somethingToDraftFrom, type BriefInput } from "@/data/communications/brief-draft";
import { checkAnswer, usableParts, type Parts } from "@/data/communications/brief-draft-check";
import type { BriefFrom, DraftQuestion } from "@/data/communications/design";
import { findJob, lockRequestTx } from "@/data/communications/request-queries";
import { listDesignJobs } from "@/data/communications/work";
import { AiDraftError } from "@/data/platform/ai";
import { getAiBriefService, type AiBriefService } from "@/data/platform/ai-design-brief";
import type { Tx } from "@/data/platform/db";
import { OWN_JOB } from "./communications-design";
import { REQUEST_GONE } from "./communications-requests";
import { assertOpen, changed, handles, Refusal } from "./communications";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * Story 22.15: an AI draft of "What are you looking for?". Whoever may edit the brief may ask for one, until it is
 * sent. Nothing is saved: the draft goes back to the page. The claim is recorded before the call, so a failed one counts
 * to the limits, and no connection is held while the AI writes. Events hold ids and counts only; nothing of the input or
 * the answer is logged, only a code.
 */

export const DRAFTED_ACTION = "communication_request.brief_drafted";
export const DRAFTS_PER_REQUEST_PER_DAY = 12;
export const DRAFTS_PER_PERSON_PER_HOUR = 30;
export const DRAFT_FAILED = "The draft didn't work. Your brief is as it was.";
export const DRAFT_LIMIT = "That's enough drafting for now. Try again later.";
export const NOTHING_TO_DRAFT = "There is nothing to draft from yet.";
const TIMEOUT_MS = 60_000;
/** Less than this left is not worth a second call. */
const RETRY_MIN_MS = 8_000;

export type BriefDraft = { description: string; questions: DraftQuestion[] };

async function assertUnderLimitsTx(tx: Tx, a: UserActor, requestId: string, now: Date) {
  // One person's drafts wait their turn, so two at once cannot both be the last one.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`brief-draft:${a.userId}`}, 0))`);
  const drafted = and(eq(auditEvent.action, DRAFTED_ACTION), eq(auditEvent.outcome, "allowed"));
  const lately = await tx
    .select({ at: auditEvent.occurredAt })
    .from(auditEvent)
    .where(and(drafted, eq(auditEvent.recordId, requestId), gte(auditEvent.occurredAt, new Date(now.getTime() - 26 * 3_600_000))));
  const mine = await tx
    .select({ id: auditEvent.id })
    .from(auditEvent)
    .where(and(drafted, eq(auditEvent.actorUserId, a.userId), gte(auditEvent.occurredAt, new Date(now.getTime() - 3_600_000))));
  const today = lately.filter((e) => churchDate(e.at) === churchDate(now)).length;
  if (today >= DRAFTS_PER_REQUEST_PER_DAY || mine.length >= DRAFTS_PER_PERSON_PER_HOUR) throw new Refusal("rate_limited", DRAFT_LIMIT);
}

type Claim = { requestId: string; from: BriefFrom; input: BriefInput };

async function claimTx(tx: Tx, a: UserActor, jobId: string, answered: DraftQuestion[], offered: boolean, now: Date): Promise<Claim> {
  // Without the module, what is not their own job is refused like the rest of it, there or not.
  const gone = () => (assertOpen(a), new Refusal("not_found", REQUEST_GONE));
  const job = isId(jobId) ? await findJob(tx, jobId) : null;
  const row = job?.kind === "design" ? await lockRequestTx(tx, job.requestId) : null;
  if (!job || !row || (job.ownerId !== a.userId && !handles(a))) throw gone();
  const [d] = await listDesignJobs(tx, { requestIds: [row.id] }, churchDate(now));
  if (!d) throw gone();
  // No key: nothing is sent or recorded.
  if (!offered) throw new Refusal("unavailable", DRAFT_FAILED);
  if (d.now.state !== "to_send") throw changed();
  if (!somethingToDraftFrom(d.from)) throw new Refusal("invalid_input", NOTHING_TO_DRAFT);
  await assertUnderLimitsTx(tx, a, row.id, now);
  return { requestId: row.id, from: d.from, input: briefInput(d.from, answered) };
}

const parse = (answer: string): unknown => {
  try {
    return JSON.parse(answer);
  } catch {
    return null;
  }
};

/** One answer checked, and on a miss one more with the reasons, if there is time. */
export async function writeParts(service: AiBriefService, input: BriefInput, timeoutMs = TIMEOUT_MS): Promise<Parts> {
  const deadline = Date.now() + timeoutMs;
  const first = checkAnswer(parse(await service.draftBrief(input, timeoutMs)), input);
  let parts: Parts | null = null;
  const left = deadline - Date.now();
  if (first.reasons.length > 0 && left >= RETRY_MIN_MS) {
    // A second call that fails leaves what the first got right.
    const second = await service.draftBrief(input, left, first.reasons.join(" ")).then((answer) => checkAnswer(parse(answer), input), () => null);
    if (second) parts = usableParts(second, first);
  }
  parts ??= usableParts(first);
  if (!parts) throw new AiDraftError("bad_draft");
  return parts;
}

export async function draftBrief(actor: Actor | null, jobId: string, input: { questions: DraftQuestion[] }, now: Date = new Date()): Promise<ActionResult<BriefDraft>> {
  const record = { type: "communication_request" };
  try {
    await assertAccess(actor, { permission: OWN_JOB, action: DRAFTED_ACTION, record });
    const service = getAiBriefService();
    const questions = cleanQuestions(input?.questions);
    if (!questions) return fail("invalid_input", "Keep each answer to one short line.");
    const answered = questions.filter((q) => q.answer);
    const claim = await withAccess<Claim>(
      actor,
      { permission: OWN_JOB, action: DRAFTED_ACTION, record: { ...record, id: (c) => c.requestId }, details: () => ({ jobId, answers: answered.length }) },
      (tx, a) => claimTx(tx, a, jobId, answered, service !== null, now),
    );
    const parts = await writeParts(service!, claim.input);
    const description = assembleBrief(claim.from, claim.input, parts);
    if (description === null) throw new AiDraftError("too_long");
    return ok({ description, questions: nextQuestions(answered, parts.questions) });
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message);
    if (!(error instanceof AiDraftError)) throw error;
    console.error("communications.brief_draft_failed", { code: error.code });
    return fail("ai_failed", DRAFT_FAILED);
  }
}
