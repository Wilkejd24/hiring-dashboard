import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { saveWriteupTx, WRITE_SOMETHING_FIRST, writeupSchema, type WriteupSaved, type WriteupView } from "@/src/hiring/writeups";
import { APPLICATION_NOT_FOUND } from "./candidates";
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

export type { WriteupView };

export type WriteupSaveResult = { version: number; changed: boolean };

/**
 * E03-REQ-01..05: saves the four texts from the editor's base version. Event
 * `writeup.updated` on the writeup (its id is the application id). The same
 * texts record nothing. A stale base version returns `conflict` whose
 * `details` hold the stored texts, version, editor name and time (for the
 * page only); nothing is written and no event is recorded.
 */
export async function saveWriteup(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<WriteupSaveResult>> {
  const record = { type: "candidate_writeup", id: applicationId };
  const refused = await permissionFirst<WriteupSaveResult>(actor, "writeup.manage", "writeup.updated", record);
  if (refused) return refused;
  const parsed = writeupSchema.safeParse(input);
  if (!parsed.success) {
    // Text errors highlight their field; "Write something first." and a bad base version are the message.
    const { form, baseVersion, ...fields } = fieldErrors(parsed.error);
    if (Object.keys(fields).length > 0) return fail("invalid_input", "Check the highlighted fields.", fields);
    return fail("invalid_input", baseVersion ?? form ?? WRITE_SOMETHING_FIRST);
  }
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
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
