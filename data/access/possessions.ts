import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { possessionSchema } from "@/data/offboarding/possession-input";
import { listPossessionsTx, savePossessionTx, type PossessionLine } from "@/data/offboarding/possessions";
import { getDb } from "@/data/platform/db";
import * as z from "zod";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Story 26.3: what a staff member was given. `user.manage` only. A change is logged as
 * `possession.updated` against the person, with the kind of thing and its state, never the name or the note.
 */

export type { PossessionLine };

const PERMISSION = "user.manage" as const;
const ACTION = "possession.updated";

export async function listPossessions(actor: Actor | null, personId: string): Promise<PossessionLine[]> {
  await assertAccess(actor, { permission: PERMISSION, action: "possession.listed", record: { type: "user", id: personId } });
  return getDb().transaction((tx) => listPossessionsTx(tx, personId));
}

export async function savePossession(actor: Actor | null, personId: string, input: unknown): Promise<ActionResult<null>> {
  const refused = await permissionFirst<null>(actor, PERMISSION, ACTION, { type: "user", id: personId });
  if (refused) return refused;
  if (!z.uuid().safeParse(personId).success) return fail("not_found", "That user does not exist.");
  const parsed = possessionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  const { kind, state } = parsed.data;
  try {
    await withAccess(actor, { permission: PERMISSION, action: ACTION, record: { type: "user", id: personId }, details: { kind, state } }, async (tx, a) => {
      await savePossessionTx(tx, a.userId, personId, parsed.data);
      return true;
    });
    return ok(null);
  } catch (error) {
    return hiringResult(error);
  }
}
