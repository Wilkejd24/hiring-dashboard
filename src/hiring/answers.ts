import { LONG_ANSWER_MAX, SHORT_ANSWER_MAX, type FormQuestion } from "./setup-definition";

/**
 * Answers to form and questionnaire questions (E04-REQ-24, 29, AD-E4-6).
 * Pure: no database, safe in client components.
 */

/** The answer field name for a question on a form: `q_<questionId>`. */
export const answerField = (questionId: string) => `q_${questionId}`;

export const ANSWER_REQUIRED = "Answer this question.";
const tooLong = (max: number) => `Keep this answer under ${(max + 1).toLocaleString("en-US")} characters.`;

/** One answer as typed: line breaks normalised, trimmed at the ends. */
function cleanAnswer(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
}

/**
 * E04-REQ-24, 29 (AD-E4-6): checks answers to `questions`, read from
 * `answers` by `q_<id>`. A required question left blank, or an answer past
 * its length (2,000 short, 10,000 long), is a field message keyed by the
 * field name. Unknown fields are ignored. Pure: safe on the client too.
 */
export function checkAnswers<Q extends FormQuestion & { long?: boolean }>(
  questions: readonly Q[],
  answers: Record<string, unknown>,
): { ok: true; answers: (Q & { answer: string })[] } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const out: (Q & { answer: string })[] = [];
  for (const q of questions) {
    const key = answerField(q.id);
    const answer = cleanAnswer(answers[key]);
    const max = q.long ? LONG_ANSWER_MAX : SHORT_ANSWER_MAX;
    if (q.required && answer === "") fields[key] = ANSWER_REQUIRED;
    else if (answer.length > max) fields[key] = tooLong(max);
    out.push({ ...q, answer });
  }
  return Object.keys(fields).length > 0 ? { ok: false, fields } : { ok: true, answers: out };
}
