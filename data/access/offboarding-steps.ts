import { fail, ok, type ActionResult } from "@/data/core/result";
import { fieldErrors } from "@/data/core/errors";
import { stepSchema } from "@/data/offboarding/step-input";
import { stepParts, type StepPart } from "@/data/offboarding/step-kinds";
import { addStepTx, listStepsTx, moveStepTx, removeStepTx, STEP_GONE, updateStepTx, type ListStep } from "@/data/offboarding/steps";
import { getDb, type Tx } from "@/data/platform/db";
import * as z from "zod";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Story 26.2: the offboarding list in Settings. `onboarding.manage` only. Changes are logged as
 * `offboarding.list.updated` with the step's id and what kind of change, never its words. It is church
 * content, so a read records nothing.
 */

export type { ListStep };

const PERMISSION = "onboarding.manage" as const;
const ACTION = "offboarding.list.updated";

export async function listOffboardingSteps(actor: Actor | null): Promise<ListStep[]> {
  await assertAccess(actor, { permission: PERMISSION, action: "offboarding.list.listed", record: { type: "offboarding_step" } });
  return getDb().transaction((tx) => listStepsTx(tx));
}

/** Permission first, so a refusal is recorded even when the input is wrong too. `run` answers the step's id, or null for no change. */
async function change(actor: Actor | null, kind: string, id: string | null, run: (tx: Tx, userId: string) => Promise<string | null>): Promise<ActionResult<null>> {
  try {
    await withAccess<string | null>(actor, { permission: PERMISSION, action: ACTION, record: { type: "offboarding_step", id: (done) => done! }, details: { change: kind } }, (tx, a) => run(tx, a.userId));
    return ok(null);
  } catch (error) {
    return hiringResult(error);
  }
}

const refusal = (actor: Actor | null, id: string | null) => permissionFirst<null>(actor, PERMISSION, ACTION, { type: "offboarding_step", id: id ?? undefined });
const known = (id: string) => z.uuid().safeParse(id).success;
const check = (input: unknown) => {
  const parsed = stepSchema.safeParse(input);
  return parsed.success ? { data: parsed.data } : { wrong: fail<null>("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error)) };
};

export async function addOffboardingStep(actor: Actor | null, part: StepPart, input: unknown): Promise<ActionResult<null>> {
  const refused = await refusal(actor, null);
  if (refused) return refused;
  if (!stepParts.includes(part)) return fail("invalid_input", "Choose a part.");
  const { data, wrong } = check(input);
  if (!data) return wrong!;
  return change(actor, "added", null, (tx, userId) => addStepTx(tx, userId, part, data));
}

export async function updateOffboardingStep(actor: Actor | null, id: string, input: unknown): Promise<ActionResult<null>> {
  const refused = await refusal(actor, id);
  if (refused) return refused;
  if (!known(id)) return fail("not_found", STEP_GONE);
  const { data, wrong } = check(input);
  if (!data) return wrong!;
  return change(actor, "updated", id, async (tx, userId) => (await updateStepTx(tx, userId, id, data), id));
}

export async function removeOffboardingStep(actor: Actor | null, id: string): Promise<ActionResult<null>> {
  const refused = await refusal(actor, id);
  if (refused) return refused;
  if (!known(id)) return fail("not_found", STEP_GONE);
  return change(actor, "removed", id, async (tx) => (await removeStepTx(tx, id), id));
}

export async function moveOffboardingStep(actor: Actor | null, id: string, direction: "up" | "down"): Promise<ActionResult<null>> {
  const refused = await refusal(actor, id);
  if (refused) return refused;
  if (!known(id)) return fail("not_found", STEP_GONE);
  if (direction !== "up" && direction !== "down") return fail("invalid_input", "Choose up or down.");
  return change(actor, "moved", id, async (tx, userId) => ((await moveStepTx(tx, userId, id, direction)) ? id : null));
}
