/** The names of the answer fields on a form, and how a typed value is read. Pure: safe in client components. */

/** The answer field name for a question on a form: `q_<questionId>`. */
export const answerField = (questionId: string) => `q_${questionId}`;

/** One row of a video question: `q_<questionId>_<row>_url` and `_note`. A row keeps its number while others come and go. */
export const videoField = (questionId: string, row: number, part: "url" | "note") => `${answerField(questionId)}_${row}_${part}`;

/** One answer as typed: line breaks normalised, trimmed at the ends. */
export function cleanAnswer(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
}
