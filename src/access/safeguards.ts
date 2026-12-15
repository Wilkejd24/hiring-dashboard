import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { safeguardCheckSchema, setSafeguardCheckTx, type SafeguardCheckChange } from "@/src/hiring/safeguards";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * The works-with-minors checklist through the data access layer (E06-REQ-24..27,
 * AD-4). Changes need `candidate.manage` (hiring manager and admin); the
 * profile read is part of `getApplication`. Audit details hold the
 * application id, the item and the state only (INV-9).
 */

const ACTION = "safeguard_check.updated";

/**
 * E06-REQ-25: sets one checklist item's state. Event `safeguard_check.updated`
 * with `{applicationId, item, state}`; the same state records nothing. An
 * interviewer is refused and the refusal recorded.
 */
export async function setSafeguardCheck(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
): Promise<ActionResult<{ changed: boolean; item: string; state: string }>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ changed: boolean; item: string; state: string }>(actor, "candidate.manage", ACTION, record);
  if (refused) return refused;
  const parsed = safeguardCheckSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let same: SafeguardCheckChange | null = null;
    const done = await withAccess<SafeguardCheckChange | null>(
      actor,
      {
        permission: "candidate.manage",
        action: ACTION,
        record,
        details: (r) => ({ applicationId: r.applicationId, item: r.item, state: r.state }),
      },
      async (tx, a) => {
        const r = await setSafeguardCheckTx(tx, applicationId, a.userId, parsed.data);
        if (r && !r.changed) {
          same = r;
          return null;
        }
        return r;
      },
    );
    const value: SafeguardCheckChange | null = done ?? same;
    return value ? ok({ changed: value.changed, item: value.item, state: value.state }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
