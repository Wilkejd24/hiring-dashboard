import { eq, sql } from "drizzle-orm";
import { churchDate } from "@/src/core/church-date";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { getDb, type Tx } from "@/src/platform/db";
import { activePerson, leftTimeOff, listActive, readDeciders } from "@/src/time-off/queries";
import { timeOff, timeOffSettings } from "@/src/time-off/schema";
import { Refusal } from "./communications";
import { assertAccess, isAccessRefused, withAccess, type Actor } from "./index";
import { CHECK, isId, text } from "./time-off-change";

/** Who answers requests (`time_off.set_up`), and what someone who left did for time off. */

const SET_UP = "time_off.set_up" as const;

export type TimeOffSetup = { people: { id: string; name: string }[]; approver: { id: string; name: string; active: boolean } | null; backup: { id: string; name: string; active: boolean } | null };

/** Settings → Time off. A refusal is recorded; the read itself is not, as for the other settings. */
export async function getTimeOffSetup(actor: Actor | null, now: Date = new Date()): Promise<TimeOffSetup> {
  await assertAccess(actor, { permission: SET_UP, action: "time_off_setup.viewed", record: { type: "time_off_setup" } });
  const db = getDb() as unknown as Tx;
  const [people, deciders] = await Promise.all([listActive(db), readDeciders(db, churchDate(now))]);
  return { people, approver: deciders?.approver ?? null, backup: deciders?.backup ?? null };
}

/** Requests that wait move to whoever is chosen now. */
export async function saveTimeOffSetup(actor: Actor | null, input: { approverId: string; backupId: string }): Promise<ActionResult<{ saved: true }>> {
  try {
    return ok(
      await withAccess<{ saved: true; approverId: string; backupId: string }>(
        actor,
        { permission: SET_UP, action: "time_off_setup.saved", record: { type: "time_off_setup" }, details: (r) => ({ approverId: r.approverId, backupId: r.backupId }) },
        async (tx, a) => {
          const approverId = text(input?.approverId);
          const backupId = text(input?.backupId);
          const problems: Record<string, string> = {};
          if (!isId(approverId) || !(await activePerson(tx, approverId))) problems.approverId = "Choose who approves.";
          if (!isId(backupId) || !(await activePerson(tx, backupId))) problems.backupId = "Choose a backup.";
          else if (approverId === backupId) problems.backupId = "Choose someone else as the backup.";
          if (Object.keys(problems).length > 0) throw new Refusal("invalid_input", CHECK, problems);
          const values = { approverId, backupId, updatedBy: a.userId, updatedAt: new Date() };
          await tx.insert(timeOffSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: timeOffSettings.id, set: values });
          await tx
            .update(timeOff)
            .set({ askedOf: sql`case when ${timeOff.personId} = ${approverId}::uuid then ${backupId}::uuid else ${approverId}::uuid end` })
            .where(eq(timeOff.state, "asked"));
          return { saved: true, approverId, backupId };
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
    return left && (left.job || left.waiting) ? left : null;
  });
}
