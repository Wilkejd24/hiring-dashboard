/**
 * The answers to a form question that asks for video links. The application
 * form and the server both check with this. Pure: no database, safe in client
 * components. Nothing is fetched.
 */

import { answerField, cleanAnswer, videoField } from "./answer-fields";
import type { FormQuestion } from "./setup-definition";
import { DEFAULT_VIDEOS, VIDEO_ROW_NOTE_MAX } from "./setup-text";
import { checkVideoLink } from "./video-link";

export type VideoLink = { url: string; note: string };

export const VIDEOS_REQUIRED = "Add a link to at least one video.";
export const VIDEO_NOTE_TOO_LONG = `Keep this under ${VIDEO_ROW_NOTE_MAX + 1} characters.`;
export const tooManyVideos = (max: number) => `Give at most ${max} ${max === 1 ? "video" : "videos"}. Take this one off.`;

/** The row numbers posted for a question, in order. */
function postedRows(questionId: string, answers: Record<string, unknown>): number[] {
  const prefix = `${answerField(questionId)}_`;
  const rows = new Set<number>();
  for (const key of Object.keys(answers)) {
    if (!key.startsWith(prefix)) continue;
    const row = /^(\d{1,4})_(url|note)$/.exec(key.slice(prefix.length));
    if (row) rows.add(Number(row[1]));
  }
  return [...rows].sort((a, b) => a - b);
}

/**
 * Checks one video question's rows. Empty rows are ignored, a note without a
 * link asks for the link, and the same link twice is kept once. Each message
 * is keyed by the field of its own row.
 */
export function checkVideos(question: FormQuestion, answers: Record<string, unknown>): { videos: VideoLink[]; fields: Record<string, string> } {
  const max = question.maxVideos ?? DEFAULT_VIDEOS;
  const rows = postedRows(question.id, answers);
  const fields: Record<string, string> = {};
  const videos: VideoLink[] = [];
  for (const row of rows) {
    const urlKey = videoField(question.id, row, "url");
    const noteKey = videoField(question.id, row, "note");
    const link = cleanAnswer(answers[urlKey]);
    const note = cleanAnswer(answers[noteKey]);
    if (link === "" && note === "") continue;
    const checked = checkVideoLink(link);
    if (note.length > VIDEO_ROW_NOTE_MAX) fields[noteKey] = VIDEO_NOTE_TOO_LONG;
    if (!checked.ok) {
      fields[urlKey] = checked.message;
      continue;
    }
    const same = videos.find((v) => v.url === checked.href);
    if (same) same.note ||= note;
    else if (videos.length >= max) fields[urlKey] = tooManyVideos(max);
    else videos.push({ url: checked.href, note });
  }
  if (question.required && videos.length === 0 && Object.keys(fields).length === 0) {
    fields[videoField(question.id, rows[0] ?? 0, "url")] = VIDEOS_REQUIRED;
  }
  return { videos, fields };
}

/** The links as lines of text, for anything that only knows words. */
export function videosAsText(videos: readonly VideoLink[]): string {
  return videos.map((v) => (v.note ? `${v.note.replace(/\s+/g, " ")}: ${v.url}` : v.url)).join("\n");
}
