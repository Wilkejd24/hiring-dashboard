import { eq } from "drizzle-orm";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { getDb, type Tx } from "@/data/platform/db";
import { activePerson, leftTimeOff, listActive, lockPerson, readApprover } from "@/data/time-off/queries";
import { timeOff, timeOffSettings } from "@/data/time-off/schema";
import { Refusal } from "./communications";
import { assertAccess, isAccessRefused, withAccess, type Actor } from "./index";
import { agreeWaitingTx } from "./time-off-agreed";
import { CHECK, text } from "./time-off-change";
import { isId } from "@/data/core/ids";

/** Who answers requests (`time_off.set_up`), and what someone who left did for time off. */

const SET_UP = "time_off.set_up" as const;

export type TimeOffSetup = { people: { id: string; name: string }[]; approver: { id: string; name: string; active: boolean } | null };

/** Settings → Time off. A refusal is recorded; the read itself is not, as for the other settings. */
export async function getTimeOffSetup(actor: Actor | null): Promise<TimeOffSetup> {
  await assertAccess(actor, { permission: SET_UP, action: "time_off_setup.viewed", record: { type: "time_off_setup" } });
  const db = getDb() as unknown as Tx;
  const [people, approver] = await Promise.all([listActive(db), readApprover(db)]);
  return { people, approver };
}

/** Requests that wait move to whoever is chosen now; the new approver's own are a yes. */
export async function saveTimeOffSetup(actor: Actor | null, input: { approverId: string }): Promise<ActionResult<{ saved: true }>> {
  try {
    return ok(
      await withAccess<{ saved: true; approverId: string }>(
        actor,
        { permission: SET_UP, action: "time_off_setup.saved", record: { type: "time_off_setup" }, details: (r) => ({ approverId: r.approverId }) },
        async (tx, a) => {
          const approverId = text(input?.approverId);
          if (isId(approverId)) await lockPerson(tx, approverId);
          if (!isId(approverId) || !(await activePerson(tx, approverId))) throw new Refusal("invalid_input", CHECK, { approverId: "Choose who approves." });
          const values = { approverId, backupId: null, updatedBy: a.userId, updatedAt: new Date() };
          await tx.insert(timeOffSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: timeOffSettings.id, set: values });
          await agreeWaitingTx(tx, approverId);
          await tx.update(timeOff).set({ askedOf: approverId }).where(eq(timeOff.state, "asked"));
          return { saved: true, approverId };
        },
      ).then(() => ({ saved: true as const })),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

/** For the page of someone deactivated: their part in time off. Null, and nothing recorded, when they had none. */
export async function getLeftTimeOff(actor: Actor | null, userId: string) {
  return withAccess<Awaited<ReturnType<typeof leftTimeOff>> | null>(actor, { permission: "user.manage", action: "time_off_setup.left_viewed", record: { type: "time_off_setup" } }, async (tx) => {
    const left = isId(userId) ? await leftTimeOff(tx, userId) : null;
    return left && (left.approver || left.waiting) ? left : null;
  });
}
