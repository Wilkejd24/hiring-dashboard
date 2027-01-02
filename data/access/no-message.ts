// Chooses to send nothing to someone already declined.

import { ok, fail, type ActionResult } from "@/data/core/result";
import { chooseNoMessageTx } from "@/data/comms/no-message";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * For someone declined and not told, as the decision batch does it: needs `message.send`. Event
 * `application.no_message` with ids only, never the reason; choosing again records nothing.
 */
export async function chooseNoMessage(actor: Actor | null, applicationId: string): Promise<ActionResult<{ applicationId: string }>> {
  const refused = await permissionFirst<{ applicationId: string }>(actor, "message.send", "application.no_message", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let found = false;
    await withAccess<{ applicationId: string; roleId: string } | null>(
      actor,
      { permission: "message.send", action: "application.no_message", record: { type: "application", id: applicationId }, details: (r) => ({ roleId: r.roleId }) },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const r = await chooseNoMessageTx(tx, applicationId, a.userId);
        found = r !== null;
        return r?.changed ? r : null;
      },
    );
    return found ? ok({ applicationId }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
