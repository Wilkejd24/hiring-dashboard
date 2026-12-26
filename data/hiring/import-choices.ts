// The shapes of what the hiring manager chooses during an import: stage and outcome choices, the ZIP listing and hand assignments.

import * as z from "zod";
import { outcomeChoices } from "@/data/core/import-values";

/** The hiring manager's step 2 choices: file stage key → stage id or "skip"; file outcome key → outcome. */
export const importChoicesSchema = z.object({
  stages: z.record(z.string().max(200), z.string().max(64)).default({}),
  outcomes: z.record(z.string().max(200), z.enum(outcomeChoices)).default({}),
});
export type ImportChoices = z.infer<typeof importChoicesSchema>;

/** The ZIP listing the browser read (preview), or the server read itself (confirm). */
export const zipEntriesSchema = z
  .array(z.object({ path: z.string().min(1).max(1024), size: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }))
  .max(5000);

/** Hand assignments: an unmatched file's name → the row index it attaches to (AD-22). */
export const assignmentsSchema = z.record(z.string().min(1).max(1024), z.number().int().min(0));
export type Assignments = z.infer<typeof assignmentsSchema>;
