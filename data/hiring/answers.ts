import { LONG_ANSWER_MAX, SHORT_ANSWER_MAX } from "./setup-text";
import { answerField, cleanAnswer } from "./answer-fields";
import type { FormQuestion } from "./setup-definition";
import { checkVideos, videosAsText, type VideoLink } from "./video-answers";
import { checkVideoLink, VIDEO_URL_HTTPS, VIDEO_URL_MAX, VIDEO_URL_REQUIRED } from "./video-link";

/**
 * Answers to form and questionnaire questions (E04-REQ-24, 29, AD-E4-6).
 * Pure: no database, safe in client components.
 */

export { answerField };

export const ANSWER_REQUIRED = "Answer this question.";
const tooLong = (max: number) => `Keep this answer under ${(max + 1).toLocaleString("en-US")} characters.`;

/**
 * E04-REQ-24, 29 (AD-E4-6): checks answers to `questions`, read from
 * `answers` by `q_<id>`. A required question left blank, or an answer past
 * its length (2,000 short, 10,000 long), is a field message keyed by the
 * field name. A video question is checked row by row (`./video-answers`).
 * Unknown fields are ignored. Pure: safe on the client too.
 */
export function checkAnswers<Q extends FormQuestion & { long?: boolean }>(
  questions: readonly Q[],
  answers: Record<string, unknown>,
): { ok: true; answers: (Q & { answer: string; videos?: VideoLink[] })[] } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const out: (Q & { answer: string; videos?: VideoLink[] })[] = [];
  for (const q of questions) {
    if (q.kind === "videos") {
      const checked = checkVideos(q, answers);
      Object.assign(fields, checked.fields);
      out.push({ ...q, answer: videosAsText(checked.videos), ...(checked.videos.length ? { videos: checked.videos } : {}) });
      continue;
    }
    const key = answerField(q.id);
    const answer = cleanAnswer(answers[key]);
    const max = q.long ? LONG_ANSWER_MAX : SHORT_ANSWER_MAX;
    if (q.required && answer === "") fields[key] = ANSWER_REQUIRED;
    else if (answer.length > max) fields[key] = tooLong(max);
    out.push({ ...q, answer });
  }
  return Object.keys(fields).length > 0 ? { ok: false, fields } : { ok: true, answers: out };
}

export { VIDEO_URL_HTTPS, VIDEO_URL_MAX, VIDEO_URL_REQUIRED };

/** E04-REQ-33 (D10): the longest intro video note kept. */
export const VIDEO_NOTE_MAX = 2000;
export const VIDEO_FIELDS = { url: "url", note: "note" } as const;
/**
 * E04-REQ-33 (D10): an intro video is one `https` link (at most 2,000
 * characters, no user name or password in it) and an optional note (at most
 * 2,000). Field messages are keyed `url` and `note`. Nothing is fetched.
 */
export function checkIntroVideo(url: unknown, note: unknown): { ok: true; url: string; note: string } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const link = cleanAnswer(url);
  const text = cleanAnswer(note);
  const checked = checkVideoLink(link);
  if (!checked.ok) fields.url = checked.message;
  if (text.length > VIDEO_NOTE_MAX) fields.note = tooLong(VIDEO_NOTE_MAX);
  return checked.ok && Object.keys(fields).length === 0 ? { ok: true, url: checked.href, note: text } : { ok: false, fields };
}
