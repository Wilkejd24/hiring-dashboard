import * as z from "zod";
import { unknownFillIns } from "./fill-ins";
import { BODY_MAX_LENGTH, sendableMessageKinds, SUBJECT_MAX_LENGTH } from "./model";

/**
 * The one template schema (E05-REQ-18, 21, 22, story 5.2), used by the
 * Templates form before it submits and by the server before it saves. Kept
 * free of database imports so the form can use it. Trimmed at the ends only,
 * so the body's line breaks are kept.
 */

export const TEMPLATE_NAME_MAX_LENGTH = 80;

export const TEMPLATE_NAME_TOO_LONG = "Keep the name to 80 characters or fewer.";
export const TEMPLATE_SUBJECT_TOO_LONG = "Keep the subject to 200 characters or fewer.";
export const TEMPLATE_BODY_TOO_LONG = "Keep the message to 10,000 characters or fewer.";
export const DUPLICATE_TEMPLATE_NAME = "A template with this name already exists.";

/** E05-REQ-22: names every unknown `{…}`. */
export function unknownFillInMessage(tokens: string[]): string {
  return tokens.length === 1
    ? `${tokens[0]} isn't a fill-in. Use only the fill-ins listed.`
    : `${tokens.join(", ")} aren't fill-ins. Use only the fill-ins listed.`;
}

function noUnknownFillIns(value: string, ctx: z.RefinementCtx) {
  const unknown = unknownFillIns(value);
  if (unknown.length > 0) ctx.addIssue({ code: "custom", message: unknownFillInMessage(unknown) });
}

export const templateSchema = z.object({
  name: z
    .string({ error: "Enter a name." })
    .trim()
    .min(1, { error: "Enter a name." })
    .max(TEMPLATE_NAME_MAX_LENGTH, { error: TEMPLATE_NAME_TOO_LONG })
    .refine((v) => !/[\r\n]/.test(v), { error: "Keep the name on one line." }),
  kind: z.enum(sendableMessageKinds, { error: "Choose update or decision." }),
  subject: z
    .string({ error: "Enter a subject." })
    .trim()
    .min(1, { error: "Enter a subject." })
    .max(SUBJECT_MAX_LENGTH, { error: TEMPLATE_SUBJECT_TOO_LONG })
    .refine((v) => !/[\r\n]/.test(v), { error: "Keep the subject on one line." })
    .superRefine(noUnknownFillIns),
  body: z
    .string({ error: "Write the message." })
    .trim()
    .min(1, { error: "Write the message." })
    .max(BODY_MAX_LENGTH, { error: TEMPLATE_BODY_TOO_LONG })
    .superRefine(noUnknownFillIns),
});
export type TemplateInput = z.infer<typeof templateSchema>;

/** Per-field messages for the form, keyed by field (the first issue per field). */
export function templateFieldErrors(input: unknown): Record<string, string> | null {
  const parsed = templateSchema.safeParse(input);
  if (parsed.success) return null;
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return fields;
}
