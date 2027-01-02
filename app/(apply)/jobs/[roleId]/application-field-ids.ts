// Which element on the application form holds each field, so a message can take the person to it.

import { answerField } from "@/data/hiring/answer-fields";
import type { FormQuestion } from "@/data/hiring/setup-definition";

/** The id of each fixed field, for the error summary's links. */
export const FIELD_IDS: Record<string, string> = {
  firstName: "apply-first-name",
  lastName: "apply-last-name",
  email: "apply-email",
  phone: "apply-phone",
  addressLine1: "apply-address1",
  addressLine2: "apply-address2",
  addressCity: "apply-city",
  addressState: "apply-state",
  addressPostalCode: "apply-zip",
  resume: "apply-resume",
  coverLetter: "apply-cover",
};

/** The role's questions' field names in the order they appear: a video question's are its rows, link before note. */
export function questionFieldKeys(formQuestions: readonly FormQuestion[], fields: Record<string, string>): string[] {
  // By row number (`q_<id>_<row>_<part>`): rows are numbered as they are added, so that is their order on the page.
  const rowOf = (key: string) => Number(key.split("_")[2]);
  const inOrder = (a: string, b: string) => rowOf(a) - rowOf(b) || (a.endsWith("_url") ? -1 : 1);
  return formQuestions.flatMap((q) => {
    const key = answerField(q.id);
    return q.kind === "videos" ? Object.keys(fields).filter((k) => k.startsWith(`${key}_`)).sort(inOrder) : [key];
  });
}
