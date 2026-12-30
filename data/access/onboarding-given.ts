import * as z from "zod";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { user } from "@/data/core/schema";
import { addedLineSchema } from "@/data/hiring/onboarding-task-input";
import { addLineTx, removeLineTx, tieAccountTx } from "@/data/hiring/onboarding-given";
import { givenViewTx, onboardingIdTx, type GivenView } from "@/data/hiring/onboarding-given-view";
import { untickTaskTx } from "@/data/hiring/onboarding-tasks";
import { taskApplicationIdTx } from "@/data/hiring/onboarding-lock";
import { can } from "@/data/identity/permissions";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { and, eq } from "drizzle-orm";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Story 26.10: what a new hire was given. `onboarding.manage` to see it and add to it; naming their portal account is
 * a Portal admin's (`user.manage`). The new hire never reads it. Events carry ids, never a name, label or note.
 */

export type { GivenView };

const GONE = "This onboarding isn't available. Reload the page.";
const isId = (id: string) => z.uuid().safeParse(id).success;

export async function getGiven(actor: Actor | null, applicationId: string): Promise<GivenView | null> {
  return withAccess<GivenView | null>(
    actor,
    { permission: "onboarding.manage", action: "onboarding.given_viewed", record: { type: "application", id: applicationId } },
    async (tx, a) => (isId(applicationId) ? givenViewTx(tx, applicationId, can(a, "user.manage")) : null),
  );
}

export async function tieAccount(actor: Actor | null, applicationId: string, userId: string | null): Promise<ActionResult<null>> {
  const record = { type: "application", id: applicationId } as const;
  const refused = await permissionFirst<null>(actor, "user.manage", "onboarding.account_tied", record);
  if (refused) return refused;
  if (userId !== null && !isId(userId)) return fail("invalid_input", "Choose an account.", { userId: "Choose an account." });
  try {
    const done = await withAccess<boolean | null>(actor, { permission: "user.manage", action: "onboarding.account_tied", record, details: () => ({ applicationId, userId }) }, async (tx, a) => {
      const id = isId(applicationId) ? await onboardingIdTx(tx, applicationId) : null;
      if (!id) return null;
      await assertNotArchivedTx(tx, applicationId);
      if (userId) {
        const [active] = await tx.select({ id: user.id }).from(user).where(and(eq(user.id, userId), eq(user.active, true)));
        if (!active) return null;
      }
      await tieAccountTx(tx, id, userId, a.userId);
      return true;
    });
    return done ? ok(null) : fail("not_found", GONE);
  } catch (error) {
    return hiringResult(error);
  }
}

export async function addGiven(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<null>> {
  const record = { type: "application", id: applicationId } as const;
  const refused = await permissionFirst<null>(actor, "onboarding.manage", "onboarding.given_added", record);
  if (refused) return refused;
  const parsed = addedLineSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  return changeLine(actor, applicationId, "onboarding.given_added", async (tx, id, userId) => (await addLineTx(tx, id, userId, parsed.data.label, parsed.data.note), true));
}

export async function removeGiven(actor: Actor | null, applicationId: string, lineId: string): Promise<ActionResult<null>> {
  const refused = await permissionFirst<null>(actor, "onboarding.manage", "onboarding.given_removed", { type: "application", id: applicationId });
  if (refused) return refused;
  return changeLine(actor, applicationId, "onboarding.given_removed", async (tx, id) => (isId(lineId) ? removeLineTx(tx, id, lineId) : false));
}

type Tx = Parameters<typeof addLineTx>[0];

async function changeLine(actor: Actor | null, applicationId: string, action: string, run: (tx: Tx, onboardingId: string, userId: string) => Promise<boolean>): Promise<ActionResult<null>> {
  try {
    const done = await withAccess<boolean | null>(actor, { permission: "onboarding.manage", action, record: { type: "application", id: applicationId }, details: () => ({ applicationId }) }, async (tx, a) => {
      const id = isId(applicationId) ? await onboardingIdTx(tx, applicationId) : null;
      if (!id) return null;
      await assertNotArchivedTx(tx, applicationId);
      return (await run(tx, id, a.userId)) || null;
    });
    return done ? ok(null) : fail("not_found", GONE);
  } catch (error) {
    return hiringResult(error);
  }
}

/** Unticks a step that gives something. Whoever may tick it: the assignee, or a manager. */
export async function untickOnboardingTask(actor: Actor | null, taskId: string): Promise<ActionResult<null>> {
  const record = { type: "onboarding_task", id: taskId } as const;
  const action = "onboarding.task.updated";
  const refused = await permissionFirst<null>(actor, "onboarding.view", action, record);
  if (refused) return refused;
  try {
    const done = await withAccess<{ onboardingId: string; taskId: string } | null>(
      actor,
      { permission: "onboarding.view", action, record, details: (r) => ({ onboardingId: r.onboardingId, taskId: r.taskId, change: "reopened" }) },
      async (tx, a) => {
        const applicationId = await taskApplicationIdTx(tx, taskId);
        if (!applicationId) return null;
        await assertNotArchivedTx(tx, applicationId);
        return untickTaskTx(tx, taskId, a.userId, can(a, "onboarding.manage"));
      },
    );
    return done ? ok(null) : fail("not_found", GONE);
  } catch (error) {
    return hiringResult(error);
  }
}
