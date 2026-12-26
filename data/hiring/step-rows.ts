// Reads of an application's own setup version and step rows that the step operations share.

import { and, desc, eq } from "drizzle-orm";
import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import {
  stepsOf,
  type CandidateStep,
  type SetupDefinition,
  type StepKind,
} from "./setup-definition";

/**
 * Candidate steps and the role's own form questions (E04-REQ-22..32, 36, 37,
 * AD-E4-6, AD-E4-7). Each operation takes an open transaction and checks no
 * permission: `data/access/steps.ts` reaches them through the staff gate
 * (`withAccess`) or the applicant gate (`withApplicantAccess`), and
 * `data/access/public.ts` through the public intake. A step's state lives in
 * `candidate_step`; a step with no row is "Not sent". Steps always come from
 * the application's own setup version (AD-5).
 */

export const stepIdSchema = z.uuid();

/** An application with its own setup version's definition (locked with `lock`). */
export async function ownApplicationTx(tx: Tx, applicationId: string, opts: { lock?: boolean } = {}) {
  if (!stepIdSchema.safeParse(applicationId).success) return null;
  const query = tx
    .select({
      id: schema.application.id,
      roleId: schema.application.roleId,
      roleTitle: schema.role.title,
      outcome: schema.application.outcome,
      setupVersionId: schema.application.setupVersionId,
      definition: schema.roleSetupVersion.definition,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(schema.roleSetupVersion, eq(schema.roleSetupVersion.id, schema.application.setupVersionId))
    .where(eq(schema.application.id, applicationId));
  const [row] = opts.lock ? await query.for("update", { of: schema.application }) : await query;
  return row ?? null;
}

/** The role's setup versions' definitions, newest first. */
async function roleDefinitionsTx(tx: Tx, roleId: string): Promise<SetupDefinition[]> {
  const rows = await tx
    .select({ definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.roleId, roleId))
    .orderBy(desc(schema.roleSetupVersion.version));
  return rows.map((r) => r.definition);
}

/** The step kinds staff can record for a candidate. */
export type RecordableKind = "questionnaire" | "intro_video";
export const isRecordable = (kind: StepKind): kind is RecordableKind => kind === "questionnaire" || kind === "intro_video";

/**
 * Steps that reached the role after this application was entered. An
 * application keeps its own setup version (AD-5), so these are never sent to
 * the candidate; staff can record them. `recorded` are those with a
 * `candidate_step` row (from any version, so one stays after the role drops
 * it); `open` are the current version's questionnaire and intro video steps
 * with nothing recorded.
 */
export async function laterStepsTx(tx: Tx, app: { roleId: string; definition: SetupDefinition }, rowStepIds: readonly string[]) {
  const own = new Set(stepsOf(app.definition).map((s) => s.id));
  const versions = await roleDefinitionsTx(tx, app.roleId);
  const recorded: CandidateStep[] = [];
  for (const id of rowStepIds) {
    if (own.has(id)) continue;
    const step = versions.flatMap((d) => stepsOf(d)).find((s) => s.id === id);
    if (step) recorded.push(step);
  }
  const have = new Set([...own, ...rowStepIds]);
  const open = versions.length ? stepsOf(versions[0]).filter((s) => isRecordable(s.kind) && !have.has(s.id)) : [];
  return { recorded, open };
}

export async function stepRowTx(tx: Tx, applicationId: string, stepId: string) {
  const [row] = await tx
    .select()
    .from(schema.candidateStep)
    .where(and(eq(schema.candidateStep.applicationId, applicationId), eq(schema.candidateStep.stepId, stepId)))
    .for("update");
  return row ?? null;
}

export const STEP_GONE = "This step isn't in the candidate's setup version. Reload the page.";
