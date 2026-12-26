// Reads the facts the Needs you rules use from the hiring tables.

import { and, eq, inArray, isNotNull, max } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import type { Stage } from "./setup-definition";
import { type NeedsYouFacts, OFFERED_STAGE_NAME } from "./needs-you";
import { currentSetup, notStageRemoval } from "./needs-you-setup";

/** The facts that come from the hiring tables, by application id. The caller adds the contact and decision facts. */
export type HiringFacts = Pick<
  NeedsYouFacts,
  "stageIndex" | "stageCount" | "offeredIndex" | "hasNote" | "lastStepCompletedAt" | "lastStaffActionAt"
> & {
  /** The offered stage (Consistory vote) in the role's current stages, for the move Today offers. */
  offeredStage: Stage | null;
};

/**
 * Reads, for the given applications of one role or several, the facts the rules need.
 * "Staff" is any history entry with an actor: applicant actions are written
 * with no actor (a step the candidate completes is not a staff action).
 */
export async function needsYouFactsTx(tx: Tx, roleId: string | readonly string[], applicationIds: string[]): Promise<Map<string, HiringFacts>> {
  const result = new Map<string, HiringFacts>();
  const roleIds = typeof roleId === "string" ? [roleId] : [...roleId];
  if (applicationIds.length === 0 || roleIds.length === 0) return result;
  const apps = await tx
    .select({
      id: schema.application.id,
      stageId: schema.application.stageId,
      createdAt: schema.application.createdAt,
      definition: schema.roleSetupVersion.definition,
    })
    .from(schema.application)
    .innerJoin(schema.roleSetupVersion, currentSetup())
    .where(and(inArray(schema.application.roleId, roleIds), inArray(schema.application.id, applicationIds)));
  const ids = apps.map((a) => a.id);
  if (ids.length === 0) return result;
  // One after the other: a transaction is one connection.
  const notes = await tx
    .selectDistinct({ applicationId: schema.note.applicationId })
    .from(schema.note)
    .where(inArray(schema.note.applicationId, ids));
  const staff = await tx
    .select({ applicationId: schema.applicationHistory.applicationId, at: max(schema.applicationHistory.occurredAt) })
    .from(schema.applicationHistory)
    .where(and(inArray(schema.applicationHistory.applicationId, ids), isNotNull(schema.applicationHistory.actorUserId), notStageRemoval()))
    .groupBy(schema.applicationHistory.applicationId);
  const steps = await tx
    .select({ applicationId: schema.candidateStep.applicationId, at: max(schema.candidateStep.completedAt) })
    .from(schema.candidateStep)
    .where(and(inArray(schema.candidateStep.applicationId, ids), eq(schema.candidateStep.status, "completed")))
    .groupBy(schema.candidateStep.applicationId);
  const hasNote = new Set(notes.map((n) => n.applicationId));
  const staffAt = new Map(staff.map((s) => [s.applicationId, s.at]));
  const stepAt = new Map(steps.map((s) => [s.applicationId, s.at]));
  for (const a of apps) {
    const stages = a.definition.stages;
    result.set(a.id, {
      stageIndex: stages.findIndex((s) => s.id === a.stageId),
      stageCount: stages.length,
      offeredIndex: stages.findIndex((s) => s.name.trim().toLowerCase() === OFFERED_STAGE_NAME),
      offeredStage: stages.find((s) => s.name.trim().toLowerCase() === OFFERED_STAGE_NAME) ?? null,
      hasNote: hasNote.has(a.id),
      lastStepCompletedAt: stepAt.get(a.id) ?? null,
      lastStaffActionAt: staffAt.get(a.id) ?? a.createdAt,
    });
  }
  return result;
}
