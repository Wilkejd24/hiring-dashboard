// Shared setup for the video link tests: a video question and its posted rows.

import { v7 as uuidv7 } from "uuid";
import { videoField } from "@/data/hiring/answer-fields";
import type { FormQuestion } from "@/data/hiring/setup-definition";

export const VIDEOS_LABEL_TEXT = "Videos of you teaching ocelot";

export const videoQuestion = (over: Partial<FormQuestion> = {}): FormQuestion => ({
  id: uuidv7(),
  label: VIDEOS_LABEL_TEXT,
  help: "",
  required: true,
  kind: "videos",
  maxVideos: 3,
  ...over,
});

/** The fields the form posts for these rows of [link, note]. */
export function videoRows(question: { id: string }, rows: string[][]): Record<string, string> {
  return Object.fromEntries(
    rows.flatMap(([link, note = ""], row) => [
      [videoField(question.id, row, "url"), link],
      [videoField(question.id, row, "note"), note],
    ]),
  );
}
