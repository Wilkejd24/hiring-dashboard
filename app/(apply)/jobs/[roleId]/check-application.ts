// The checks the browser makes on an application before sending it (the server checks again).

import { acceptsApplicationFileByName, acceptsResultFileByName } from "@/data/core/document-types";
import { assessmentFileField, assessmentKeys } from "@/data/hiring/assessments";
import { dropEmptyFiles } from "@/data/hiring/form-files";
import type { FormQuestion } from "@/data/hiring/setup-definition";
import { checkVideos } from "@/data/hiring/video-answers";
import { INTAKE_FIELDS, intakeFormSchema } from "@/data/hiring/intake-form";

export type Fields = Record<string, string>;

/** The text fields the browser checks before sending (the server checks them again). */
const CONTACT_FIELDS = ["firstName", "lastName", "email", "phone", "addressLine1", "addressLine2", "addressCity", "addressState", "addressPostalCode"] as const;

/** The messages to show by field, empty when all is well. Also takes the empty file fields out of `data`. */
export function checkApplication(data: FormData, formQuestions: readonly FormQuestion[]): Fields {
  const local: Fields = {};
  // Video links are checked here by the server's own function, so each row's message shows at once.
  const typed = Object.fromEntries(data);
  for (const q of formQuestions) if (q.kind === "videos") Object.assign(local, checkVideos(q, typed).fields);
  // Story 15.1: the contact details, checked here with the server's own rules so every message shows at once.
  const contact = intakeFormSchema.safeParse(Object.fromEntries(CONTACT_FIELDS.map((key) => [key, data.get(INTAKE_FIELDS[key]) ?? ""])));
  if (!contact.success) for (const issue of contact.error.issues) local[String(issue.path[0])] ??= issue.message;
  for (const key of [INTAKE_FIELDS.resume, INTAKE_FIELDS.coverLetter]) {
    const file = data.get(key);
    if (!(file instanceof File) || file.size === 0) {
      if (key === INTAKE_FIELDS.resume) local.resume = "Choose your resume.";
      data.delete(key);
      continue;
    }
    const check = acceptsApplicationFileByName(file.name, file.size);
    if (!check.ok) local[key] = check.message;
  }
  // Story 4.4: result files, pre-checked by name and size; empty file inputs are not sent.
  dropEmptyFiles(data);
  for (const key of assessmentKeys) {
    const file = data.get(assessmentFileField(key));
    if (!(file instanceof File)) continue;
    const check = acceptsResultFileByName(file.name, file.size);
    if (!check.ok) local[assessmentFileField(key)] = check.message;
  }
  return local;
}
