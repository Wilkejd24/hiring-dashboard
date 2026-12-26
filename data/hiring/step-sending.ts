// Opens, sends and asks again for a candidate step.

import { and, eq, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";
import { stepsOf, type SetupDefinition, type StepKind } from "./setup-definition";
import { ownApplicationTx, stepIdSchema, STEP_GONE, stepRowTx } from "./step-rows";

/**
 * E04-REQ-27 (D1): in the intake transaction, every "open right after
 * applying" step (any kind, story 4.4) gets a `sent` row. Returns how many
 * steps were opened.
 */
export async function openOnApplyTx(tx: Tx, applicationId: string, definition: SetupDefinition, now: Date = new Date()): Promise<number> {
  const open = stepsOf(definition).filter((s) => s.openOnApply);
  if (open.length === 0) return 0;
  await tx.insert(schema.candidateStep).values(
    open.map((s) => ({ id: uuidv7(), applicationId, stepId: s.id, kind: s.kind, status: "sent" as const, sentAt: now, sentBy: null, completedAt: null })),
  );
  return open.length;
}

export type StepChange = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  candidateStepId: string;
  stepId: string;
  stepTitle: string;
  kind: StepKind;
  /** Send: the step was already sent and is sent again. */
  resent: boolean;
  /** Ask again: how many submissions were superseded. */
  supersededCount: number;
};

const CLOSED_MESSAGE = "This application is closed, so its steps can't be sent.";

async function sendableStepTx(tx: Tx, applicationId: string, stepId: string) {
  const app = await ownApplicationTx(tx, applicationId, { lock: true });
  if (!app) return null;
  if (app.outcome) throw new HiringInputError("application_closed", CLOSED_MESSAGE);
  const step = stepIdSchema.safeParse(stepId).success ? stepsOf(app.definition).find((s) => s.id === stepId) : undefined;
  if (!step) throw new HiringInputError("unknown_step", STEP_GONE);
  return { app, step };
}

/**
 * E04-REQ-28: makes a step To do for the applicant (`sent`), or sends a
 * step already sent again (new `sent_at`). A completed step is refused: the
 * hiring manager asks again instead. Writes history `step_sent`. Null when
 * the application is unknown. The caller emails the applicant in the same
 * transaction.
 */
export async function sendStepTx(tx: Tx, applicationId: string, stepId: string, actorUserId: string, now: Date = new Date()): Promise<StepChange | null> {
  const found = await sendableStepTx(tx, applicationId, stepId);
  if (!found) return null;
  const { app, step } = found;
  const existing = await stepRowTx(tx, applicationId, stepId);
  if (existing?.status === "completed") {
    throw new HiringInputError("step_completed", "This step is already done. Use Ask again to have it answered again.");
  }
  let candidateStepId: string;
  if (existing) {
    candidateStepId = existing.id;
    await tx.update(schema.candidateStep).set({ sentAt: now, sentBy: actorUserId }).where(eq(schema.candidateStep.id, existing.id));
  } else {
    candidateStepId = uuidv7();
    await tx.insert(schema.candidateStep).values({ id: candidateStepId, applicationId, stepId, kind: step.kind, status: "sent", sentAt: now, sentBy: actorUserId, completedAt: null });
  }
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "step_sent", toValue: stepId, subjectId: candidateStepId });
  return { applicationId, roleId: app.roleId, roleTitle: app.roleTitle, candidateStepId, stepId, stepTitle: step.title, kind: step.kind, resent: Boolean(existing), supersededCount: 0 };
}

/**
 * E04-REQ-32 (D9): "Ask again" on a completed step: its live submission is
 * superseded (kept, still shown on the profile), the step is `sent` again and
 * history `step_reopened` is written. Refuses a step that is not completed.
 */
export async function reopenStepTx(tx: Tx, applicationId: string, stepId: string, actorUserId: string, now: Date = new Date()): Promise<StepChange | null> {
  const found = await sendableStepTx(tx, applicationId, stepId);
  if (!found) return null;
  const { app, step } = found;
  const existing = await stepRowTx(tx, applicationId, stepId);
  if (existing?.status !== "completed") throw new HiringInputError("step_not_completed", "This step isn't done yet, so there is nothing to ask again.");
  const superseded = await tx
    .update(schema.stepSubmission)
    .set({ supersededAt: now })
    .where(and(eq(schema.stepSubmission.candidateStepId, existing.id), isNull(schema.stepSubmission.supersededAt)))
    .returning({ id: schema.stepSubmission.id });
  await tx
    .update(schema.candidateStep)
    .set({ status: "sent", sentAt: now, sentBy: actorUserId, completedAt: null })
    .where(eq(schema.candidateStep.id, existing.id));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "step_reopened", toValue: stepId, subjectId: existing.id });
  return {
    applicationId,
    roleId: app.roleId,
    roleTitle: app.roleTitle,
    candidateStepId: existing.id,
    stepId,
    stepTitle: step.title,
    kind: step.kind,
    resent: false,
    supersededCount: superseded.length,
  };
}
