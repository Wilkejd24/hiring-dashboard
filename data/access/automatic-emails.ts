import { fail, ok, type ActionResult } from "@/data/core/result";
import { checkAutoEmail } from "@/data/comms/automatic-emails/checks";
import { isAutoEmailKey, type AutoEmailKey } from "@/data/comms/automatic-emails/wording";
import {
  listAutomaticTemplatesTx,
  resetAutomaticTemplateTx,
  saveAutomaticTemplateTx,
  type AutomaticEmailItem,
} from "@/data/comms/automatic-templates";
import { getDb } from "@/data/platform/db";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * The automatic emails' wording through the data access layer. Needs `message.send` (hiring manager, admin); anyone else
 * is refused and the refusal is recorded. Events `automatic_email.listed`, `.updated` and `.reset` on the email's key:
 * the key only, never the subject or body (INV-9).
 */

export type { AutomaticEmailItem };
export const AUTOMATIC_EMAIL_GONE = "This email isn't available. Reload the page.";

export async function listAutomaticEmails(actor: Actor | null): Promise<AutomaticEmailItem[]> {
  await assertAccess(actor, { permission: "message.send", action: "automatic_email.listed", record: { type: "automatic_email" } });
  return getDb().transaction((tx) => listAutomaticTemplatesTx(tx));
}

export type AutomaticEmailSaved = { item: AutomaticEmailItem; warnings: string[] };

/** Saves new wording. Unknown `{fields}` refuse the save (field errors); a missing location field only warns. */
export async function saveAutomaticEmail(actor: Actor | null, key: string, input: { subject?: unknown; body?: unknown }): Promise<ActionResult<AutomaticEmailSaved>> {
  const refused = await permissionFirst<AutomaticEmailSaved>(actor, "message.send", "automatic_email.updated", { type: "automatic_email", id: typeof key === "string" ? key : undefined });
  if (refused) return refused;
  if (!isAutoEmailKey(key)) return fail("not_found", AUTOMATIC_EMAIL_GONE);
  if (typeof input.subject !== "string" || typeof input.body !== "string") return fail("invalid_input", "Check the highlighted fields.", { subject: "Enter a subject.", body: "Write the message." });
  const checks = checkAutoEmail(key, { subject: input.subject, body: input.body });
  if (checks.errors.subject || checks.errors.body) return fail("invalid_input", "Check the highlighted fields.", checks.errors);
  try {
    const item = await withAccess<AutomaticEmailItem>(
      actor,
      { permission: "message.send", action: "automatic_email.updated", record: { type: "automatic_email", id: key }, details: () => ({ key }) },
      (tx, a) => saveAutomaticTemplateTx(tx, key as AutoEmailKey, a.userId, { subject: input.subject as string, body: input.body as string }),
    );
    return ok({ item, warnings: checks.warnings });
  } catch (error) {
    return hiringResult(error);
  }
}

/** Back to the built-in text. Event `automatic_email.reset` only when there was saved wording. */
export async function resetAutomaticEmail(actor: Actor | null, key: string): Promise<ActionResult<{ key: AutoEmailKey }>> {
  const refused = await permissionFirst<{ key: AutoEmailKey }>(actor, "message.send", "automatic_email.reset", { type: "automatic_email", id: typeof key === "string" ? key : undefined });
  if (refused) return refused;
  if (!isAutoEmailKey(key)) return fail("not_found", AUTOMATIC_EMAIL_GONE);
  try {
    await withAccess<{ key: AutoEmailKey } | null>(
      actor,
      { permission: "message.send", action: "automatic_email.reset", record: { type: "automatic_email", id: key }, details: () => ({ key }) },
      async (tx) => ((await resetAutomaticTemplateTx(tx, key)) ? { key } : null),
    );
    return ok({ key });
  } catch (error) {
    return hiringResult(error);
  }
}
