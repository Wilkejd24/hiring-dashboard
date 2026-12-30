// Changes the offboarding list: add, edit, remove and move within a part. No permission is checked here.

import { asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import type { Tx } from "@/data/platform/db";
import { offboardingStep } from "./schema";
import type { StepInput } from "./step-input";
import { isPortalStep, stepParts, type StepPart } from "./step-kinds";

export const STEP_GONE = "This step isn't available. Reload the page.";
export const PORTAL_STEP = "This step is part of the portal and is always here.";
export const STAFF_GONE = "Choose an active staff member.";

export type ListStep = typeof offboardingStep.$inferSelect & { whoName: string | null };

/** The whole list in the order a copy gets it: by part, then the order set. */
export async function listStepsTx(tx: Tx): Promise<ListStep[]> {
  const rows = await tx
    .select({ step: offboardingStep, whoName: user.name })
    .from(offboardingStep)
    .leftJoin(user, eq(user.id, offboardingStep.whoUserId))
    .orderBy(asc(offboardingStep.position), asc(offboardingStep.id));
  return rows.map((r) => ({ ...r.step, whoName: r.whoName })).sort((a, b) => stepParts.indexOf(a.part) - stepParts.indexOf(b.part));
}

/** One change to the list at a time, so two presses never share a place in it. */
const oneAtATime = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('offboarding_step', 0))`);

async function changeable(tx: Tx, id: string) {
  await oneAtATime(tx);
  const [step] = await tx.select().from(offboardingStep).where(eq(offboardingStep.id, id));
  if (!step) throw new HiringInputError("not_found", STEP_GONE);
  if (isPortalStep(step.mark)) throw new HiringInputError("invalid_input", PORTAL_STEP);
  return step;
}

/** A named staff member must be active, unless they are already the one on the step. */
async function assertStaffTx(tx: Tx, userId: string | null, kept: string | null): Promise<void> {
  if (!userId || userId === kept) return;
  const [found] = await tx.select({ active: user.active }).from(user).where(eq(user.id, userId));
  if (!found?.active) throw new HiringInputError("invalid_input", STAFF_GONE, { whoUserId: STAFF_GONE });
}

export async function addStepTx(tx: Tx, actorUserId: string, part: StepPart, input: StepInput): Promise<string> {
  await oneAtATime(tx);
  await assertStaffTx(tx, input.whoUserId, null);
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${offboardingStep.position}), 0) + 1` })
    .from(offboardingStep)
    .where(eq(offboardingStep.part, part));
  const id = uuidv7();
  await tx.insert(offboardingStep).values({ id, part, position: Number(next), ...input, updatedBy: actorUserId });
  return id;
}

export async function updateStepTx(tx: Tx, actorUserId: string, id: string, input: StepInput): Promise<void> {
  const step = await changeable(tx, id);
  await assertStaffTx(tx, input.whoUserId, step.whoUserId);
  await tx.update(offboardingStep).set({ ...input, updatedBy: actorUserId, updatedAt: new Date() }).where(eq(offboardingStep.id, id));
}

export async function removeStepTx(tx: Tx, id: string): Promise<void> {
  await changeable(tx, id);
  await tx.delete(offboardingStep).where(eq(offboardingStep.id, id));
}

/** One place up or down within its part. False at the end of the part: nothing moved. */
export async function moveStepTx(tx: Tx, actorUserId: string, id: string, direction: "up" | "down"): Promise<boolean> {
  const step = await changeable(tx, id);
  const part = await tx.select({ id: offboardingStep.id }).from(offboardingStep).where(eq(offboardingStep.part, step.part)).orderBy(asc(offboardingStep.position), asc(offboardingStep.id));
  const at = part.findIndex((s) => s.id === id);
  const to = direction === "up" ? at - 1 : at + 1;
  if (to < 0 || to >= part.length) return false;
  [part[at], part[to]] = [part[to]!, part[at]!];
  for (const [n, row] of part.entries()) await tx.update(offboardingStep).set({ position: n + 1 }).where(eq(offboardingStep.id, row.id));
  await tx.update(offboardingStep).set({ updatedBy: actorUserId, updatedAt: new Date() }).where(eq(offboardingStep.id, id));
  return true;
}
