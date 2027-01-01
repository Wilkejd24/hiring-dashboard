// Stores and reads the answers to a role's own form questions.

import { eq } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { checkAnswers } from "./answers";
import { HiringInputError } from "./errors";
import * as schema from "./schema";
import { formQuestionsOf, type SetupDefinition } from "./setup-definition";

/**
 * E04-REQ-24: in the intake transaction, checks the answers against the
 * application's own version and stores them with each label. Throws
 * HiringInputError `invalid_input` with field messages (the version changed
 * between the check and the save). Returns how many questions were asked.
 */
export async function saveFormAnswersTx(tx: Tx, applicationId: string, definition: SetupDefinition, answers: Record<string, unknown>, now: Date = new Date()): Promise<number> {
  const questions = formQuestionsOf(definition);
  if (questions.length === 0) return 0;
  const checked = checkAnswers(questions, answers);
  if (!checked.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", checked.fields);
  await tx.insert(schema.applicationFormAnswer).values({
    applicationId,
    content: checked.answers.map((a) => ({ questionId: a.id, label: a.label, answer: a.answer, ...(a.videos ? { videos: a.videos } : {}) })),
    createdAt: now,
  });
  return questions.length;
}

/** The form answers given with an application, or null when none were asked. */
export async function formAnswersTx(tx: Tx, applicationId: string): Promise<schema.FormAnswer[] | null> {
  const [row] = await tx.select({ content: schema.applicationFormAnswer.content }).from(schema.applicationFormAnswer).where(eq(schema.applicationFormAnswer.applicationId, applicationId));
  return row?.content ?? null;
}
