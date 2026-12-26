import { and, asc, eq, isNull, ne } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { NotPermittedError } from "@/data/core/errors";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { notArchivedSql } from "./archive";
import { HiringInputError } from "./errors";
import { isFinished, type TaskState } from "./onboarding-model";
import { QUICK_WORD_EMPTY, QUICK_WORD_MAX, QUICK_WORD_TOO_LONG, quickWordKeyFor, quickWordKeys, type QuickWordKey } from "./quick-word-model";
import * as schema from "./schema";

/**
 * Story 20.4: the hire's answers. Each operation takes an open transaction and checks no permission: the hire reaches
 * them behind the applicant cookie, staff through `data/access`. An answer is personal: nothing here writes its text
 * to history, audit or a log.
 */

export const QUICK_WORD_CLOSED = "This question is closed now.";
export const QUICK_WORD_MOVED_ON = "The question has changed. Reload the page, then send your answer.";

export const quickWordSchema = z.object({
  question: z.enum(quickWordKeys, { error: QUICK_WORD_MOVED_ON }),
  answer: z
    .string({ error: QUICK_WORD_EMPTY })
    .transform((v) => v.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().min(1, { error: QUICK_WORD_EMPTY }).max(QUICK_WORD_MAX, { error: QUICK_WORD_TOO_LONG })),
});

/** What the hire's card shows: today's question, their saved answer to it, and whether one can still be sent. */
export type QuickWordCard = { question: QuickWordKey; answer: string | null; open: boolean };

async function finishedTx(tx: Tx, onboardingId: string, startDate: string, today: string): Promise<boolean> {
  const tasks = await tx.select({ state: schema.onboardingTask.state }).from(schema.onboardingTask).where(eq(schema.onboardingTask.onboardingId, onboardingId));
  return isFinished(startDate, tasks.map((t) => t.state as TaskState), today);
}

export async function quickWordCardTx(tx: Tx, onboarding: { id: string; startDate: string }, now: Date): Promise<QuickWordCard> {
  const today = churchDate(now);
  const question = quickWordKeyFor(today, onboarding.startDate);
  const [row] = await tx
    .select({ body: schema.onboardingAnswer.body })
    .from(schema.onboardingAnswer)
    .where(and(eq(schema.onboardingAnswer.onboardingId, onboarding.id), eq(schema.onboardingAnswer.question, question)));
  return { question, answer: row?.body ?? null, open: !(await finishedTx(tx, onboarding.id, onboarding.startDate, today)) };
}

/**
 * Saves the hire's answer to today's question, replacing the one before. Null when this application has no welcome
 * page. The onboarding row is locked and everything is asked again inside it. The same words again change nothing.
 */
export async function saveQuickWordTx(tx: Tx, applicationId: string, input: unknown, now: Date): Promise<{ onboardingId: string } | null> {
  const [ob] = await tx
    .select({
      id: schema.onboarding.id,
      status: schema.onboarding.status,
      startDate: schema.onboarding.startDate,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      outcome: schema.application.outcome,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .where(eq(schema.onboarding.applicationId, applicationId))
    .for("update", { of: schema.onboarding });
  if (!ob || ob.outcome !== "hired" || !ob.welcomeSentAt) return null;
  const today = churchDate(now);
  if (ob.status === "cancelled" || (await finishedTx(tx, ob.id, ob.startDate, today))) throw new NotPermittedError("quick_word_closed", QUICK_WORD_CLOSED);
  const parsed = quickWordSchema.safeParse(input);
  if (!parsed.success) throw new HiringInputError("invalid_input", parsed.error.issues[0]!.message);
  const { question, answer } = parsed.data;
  if (question !== quickWordKeyFor(today, ob.startDate)) throw new NotPermittedError("quick_word_moved_on", QUICK_WORD_MOVED_ON);
  const table = schema.onboardingAnswer;
  await tx
    .insert(table)
    .values({ onboardingId: ob.id, question, body: answer, answeredAt: now })
    .onConflictDoUpdate({ target: [table.onboardingId, table.question], set: { body: answer, answeredAt: now, readAt: null }, setWhere: ne(table.body, answer) });
  return { onboardingId: ob.id };
}

export type QuickWordAnswer = { question: QuickWordKey; body: string; answeredAt: Date; readAt: Date | null };

/** For the person page: this hire's answers, the one from before the start first. */
export async function quickWordAnswersTx(tx: Tx, applicationId: string): Promise<QuickWordAnswer[]> {
  const table = schema.onboardingAnswer;
  return tx
    .select({ question: table.question, body: table.body, answeredAt: table.answeredAt, readAt: table.readAt })
    .from(table)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, table.onboardingId))
    .where(eq(schema.onboarding.applicationId, applicationId))
    .orderBy(asc(table.answeredAt));
}

export type UnreadQuickWord = { applicationId: string; roleId: string; roleTitle: string; name: string; question: QuickWordKey; answeredAt: Date };

/** For "Needs you": unread answers, without their text. Cancelled onboardings and archived people are left out. */
export async function unreadQuickWordsTx(tx: Tx): Promise<UnreadQuickWord[]> {
  const table = schema.onboardingAnswer;
  return tx
    .select({
      applicationId: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      name: person.name,
      question: table.question,
      answeredAt: table.answeredAt,
    })
    .from(table)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, table.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(isNull(table.readAt), ne(schema.onboarding.status, "cancelled"), eq(schema.application.outcome, "hired"), notArchivedSql))
    .orderBy(asc(table.answeredAt));
}

/**
 * Marks one answer read, only if it is still the one the reader saw (`answeredAt`): an answer changed in between
 * stays unread. Null when there is no such answer.
 */
export async function markQuickWordReadTx(tx: Tx, applicationId: string, question: QuickWordKey, answeredAt: Date, now: Date): Promise<{ onboardingId: string } | null> {
  const table = schema.onboardingAnswer;
  const [ob] = await tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId)).for("update");
  if (!ob) return null;
  const mine = and(eq(table.onboardingId, ob.id), eq(table.question, question));
  const [row] = await tx.select({ answeredAt: table.answeredAt }).from(table).where(mine);
  if (!row) return null;
  if (row.answeredAt.getTime() !== answeredAt.getTime()) throw new HiringInputError("answer_changed", "They changed their answer. Reload the page to read it.");
  await tx.update(table).set({ readAt: now }).where(mine);
  return { onboardingId: ob.id };
}
