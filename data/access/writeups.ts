import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { draftInputTx } from "@/data/hiring/writeup-draft";
import { saveWriteupTx, WRITE_SOMETHING_FIRST, writeupSchema, type WriteupSaved, type WriteupView } from "@/data/hiring/writeups";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { AiDraftError } from "@/data/platform/ai";
import { getAiDraftService, type WriteupDraftTexts } from "@/data/platform/ai-writeup-draft";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * The candidate writeup through the data access layer (E03-REQ-01..07, 51,
 * 52, 53, AD-4, AD-29). Saving needs the existing `writeup.manage` (hiring
 * manager and admin; hiring manager's answer Q1): an interviewer's save is
 * refused and recorded. Everyone who views the profile reads the writeup
 * with it (`getApplication`). Audit
 * details hold ids and the version only, never writeup text.
 */

export type { WriteupView, WriteupDraftTexts };
/** E03-REQ-12: whether Draft with AI is offered (an Anthropic key is set). */
export { aiDraftAvailable } from "@/data/platform/ai-writeup-draft";

export const AI_DRAFT_FAILED = "The draft didn't work. Try again, or write it yourself.";
export const AI_DRAFT_UNAVAILABLE = "AI drafting isn't set up.";

export type WriteupSaveResult = { version: number; changed: boolean };

/**
 * E03-REQ-01..05: saves the four texts from the editor's base version. Event
 * `writeup.updated` on the writeup (its id is the application id). The same
 * texts record nothing. A stale base version returns `conflict` whose
 * `details` hold the stored texts, version, editor name and time (for the
 * page only); nothing is written and no event is recorded.
 */
export async function saveWriteup(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<WriteupSaveResult>> {
  // Checked before the permission check, so a refusal never records a malformed id.
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const record = { type: "candidate_writeup", id: applicationId };
  const refused = await permissionFirst<WriteupSaveResult>(actor, "writeup.manage", "writeup.updated", record);
  if (refused) return refused;
  const parsed = writeupSchema.safeParse(input);
  if (!parsed.success) {
    // Text errors highlight their field; "Write something first." and a bad base version are the message.
    const { form, baseVersion, draftedWithAi, ...fields } = fieldErrors(parsed.error);
    if (Object.keys(fields).length > 0) return fail("invalid_input", "Check the highlighted fields.", fields);
    return fail("invalid_input", baseVersion ?? draftedWithAi ?? form ?? WRITE_SOMETHING_FIRST);
  }
  try {
    let unchanged: WriteupSaveResult | null = null;
    const saved = await withAccess<WriteupSaved | null>(
      actor,
      {
        permission: "writeup.manage",
        action: "writeup.updated",
        record,
        details: (w) => ({ applicationId: w.applicationId, roleId: w.roleId, version: w.version }),
      },
      async (tx, a) => {
        const result = await saveWriteupTx(tx, applicationId, a.userId, parsed.data);
        if (result && !result.changed) {
          unchanged = { version: result.version, changed: false };
          return null;
        }
        return result;
      },
    );
    if (saved) return ok({ version: saved.version, changed: true });
    return unchanged ? ok(unchanged) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E03-REQ-08..14, 53, 55 (AD-32): an AI draft of the four texts, returned and
 * never stored (the editor holds it until a person saves). Needs
 * `writeup.manage`: an interviewer is refused and recorded, and the adapter is
 * not called. No key: `unavailable`, nothing sent or recorded. The input is
 * built in a read transaction that records `writeup.drafted` with ids and
 * counts only (recorded even if the API then fails, E03-REQ-55); the API runs
 * after it, so no connection is held for up to 60 seconds. Any adapter
 * failure is `ai_failed` with one safe message; the log line carries only the
 * error code (E03-REQ-13, 14).
 */
export async function draftWriteup(actor: Actor | null, applicationId: string): Promise<ActionResult<WriteupDraftTexts>> {
  // Checked before the permission check, so a refusal never records a malformed id.
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const record = { type: "candidate_writeup", id: applicationId };
  const refused = await permissionFirst<WriteupDraftTexts>(actor, "writeup.manage", "writeup.drafted", record);
  if (refused) return refused;
  const service = getAiDraftService();
  if (!service) return fail("unavailable", AI_DRAFT_UNAVAILABLE);
  let built: Awaited<ReturnType<typeof draftInputTx>>;
  try {
    built = await withAccess(
      actor,
      {
        permission: "writeup.manage",
        action: "writeup.drafted",
        record,
        details: (b) => ({ applicationId: b.applicationId, roleId: b.roleId, documentCount: b.documentCount, noteCount: b.noteCount, truncated: b.truncated }),
      },
      (tx) => draftInputTx(tx, applicationId),
    );
  } catch (error) {
    return hiringResult(error);
  }
  if (!built) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    return ok(await service.draftWriteup(built.input));
  } catch (failure) {
    const code = failure instanceof AiDraftError ? failure.code : "unknown";
    console.error("writeup.draft_failed", { code });
    return fail("ai_failed", AI_DRAFT_FAILED);
  }
}
