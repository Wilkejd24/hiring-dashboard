import { eq } from "drizzle-orm";
import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { appendHistoryTx } from "./history";
import { createOnboardingTx, startDateField } from "./hire-start-date";
import { HiringInputError } from "./errors";
import {
  applicationRatings,
  outcomeLabel,
  roleStatusLabel,
  type ApplicationOutcome,
  type ApplicationRating,
  type RoleStatus,
} from "./model";
import { currentVersionTx } from "./roles";
import * as schema from "./schema";
import { type SetupDefinition } from "./setup-definition";

/**
 * Ratings, stage moves, outcomes and reopening (E02-REQ-25..31, 48, 54..56,
 * AD-21), and the profile history (E02-REQ-32). Each operation takes an open
 * transaction and checks no app-role permission: callers reach them through
 * `data/access/moves.ts`. Each change appends its history entry in the same
 * transaction (AD-15). Every outcome, reopen and backward move needs a reason; a move to a later stage may have none (story 14).
 */

export const REASON_MAX_LENGTH = 1000;

/** Trimmed; 1–1,000 characters. */
export const reasonField = z
  .string({ error: "Enter a reason." })
  .trim()
  .min(1, { error: "Enter a reason." })
  .max(REASON_MAX_LENGTH, { error: "Keep the reason under 1,000 characters." });

/** Story 9.3 (E09-REQ-07, 08): the optional note on a forward move or a rating change. */
export const NOTE_MAX_LENGTH = 300;
export const NOTE_TOO_LONG = "Keep the note to 300 characters or fewer.";

export const ratingSchema = z.object({
  rating: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.enum(applicationRatings, { error: "Choose a rating." }).nullable()),
  /** E09-REQ-08: one optional line, saved on the rating's history entry; empty is no note. */
  note: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(NOTE_MAX_LENGTH, { error: NOTE_TOO_LONG }).optional(),
  ),
});
/**
 * Story 14 (E07-REQ-56..58): a move to a later stage of the role needs no reason; a move
 * back still does (checked in `moveStageTx`, which knows the direction). Empty is stored as no reason.
 */
export const moveStageSchema = z.object({
  stageId: z.uuid({ error: "Choose a stage." }),
  /** Story 17.1: the stage the mover saw; the move is refused if the candidate has left it since. */
  fromStageId: z.uuid().optional(),
  reason: z
    .string()
    .trim()
    .max(REASON_MAX_LENGTH, { error: "Keep the reason under 1,000 characters." })
    .optional(),
});
export const reasonSchema = z.object({ reason: reasonField });
/** A decline may also choose to send nothing, saved with it. */
export const declineSchema = z.object({ reason: reasonField, noMessage: z.boolean().optional() });
/** E08-REQ-01: Hired also needs the start date; every other outcome takes only the reason. */
export const hireSchema = z.object({ reason: reasonField, startDate: startDateField });

type LockedApplication = {
  id: string;
  roleId: string;
  roleStatus: RoleStatus;
  stageId: string;
  outcome: ApplicationOutcome | null;
  rating: ApplicationRating | null;
  definition: SetupDefinition;
};

/**
 * The application row, locked for the change, with its role status and the role's current setup version (its stages,
 * AD-5 as amended). The role lock comes first, so a stage can't be removed while someone is moved into it. Null when unknown.
 */
async function lockApplication(tx: Tx, applicationId: string): Promise<LockedApplication | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  // Lock the role before the application, in the same order as changeRoleStatusTx
  // and addCandidateTx (no deadlocks). Without the role lock, a reopen racing a
  // close-out could read the role as Open while the close-out (whose
  // `outcome is null ... for update` skips this still-Declined row) marks it
  // Filled, leaving an open application in a Filled or Closed role.
  const [ref] = await tx
    .select({ roleId: schema.application.roleId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!ref) return null;
  const [role] = await tx
    .select({ status: schema.role.status })
    .from(schema.role)
    .where(eq(schema.role.id, ref.roleId))
    .for("share");
  const [app] = await tx
    .select({
      id: schema.application.id,
      roleId: schema.application.roleId,
      stageId: schema.application.stageId,
      outcome: schema.application.outcome,
      rating: schema.application.rating,
    })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  if (!app || !role || app.roleId !== ref.roleId) return null;
  const { definition } = await currentVersionTx(tx, app.roleId);
  return { ...app, roleStatus: role.status, definition };
}

function refuseEnded(app: LockedApplication) {
  if (!app.outcome) return;
  throw new HiringInputError(
    "application_ended",
    app.outcome === "hired"
      ? "This application is Hired, so it can't move."
      : `This application is ${outcomeLabel(app.outcome)}. Reopen it before moving it.`,
    undefined,
    { outcome: app.outcome },
  );
}

export type RatingChange = {
  changed: boolean;
  applicationId: string;
  roleId: string;
  from: ApplicationRating | null;
  to: ApplicationRating | null;
};

/** E02-REQ-25, E02-UX-58: sets or clears (null) the rating. The same rating changes nothing. */
export async function setRatingTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  rating: ApplicationRating | null,
  note: string | null = null,
): Promise<RatingChange | null> {
  const app = await lockApplication(tx, applicationId);
  if (!app) return null;
  const base = { applicationId, roleId: app.roleId, from: app.rating, to: rating };
  if (app.rating === rating) return { changed: false, ...base };
  await tx.update(schema.application).set({ rating, updatedAt: new Date() }).where(eq(schema.application.id, applicationId));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "rating_changed", fromValue: app.rating, toValue: rating, reason: note });
  return { changed: true, ...base };
}

export type StageMove = { applicationId: string; roleId: string; fromStageId: string; toStageId: string };

/**
 * E02-REQ-27, 28, 54, E02-UX-65: moves an open application to another of the
 * role's current stages, whichever setup version it applied under. Ended
 * applications, the same stage and removed stages are refused.
 */
export async function moveStageTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  input: { stageId: string; fromStageId?: string; reason?: string },
): Promise<StageMove | null> {
  const app = await lockApplication(tx, applicationId);
  if (!app) return null;
  refuseEnded(app);
  if (input.fromStageId && input.fromStageId !== app.stageId) {
    const now = app.definition.stages.find((s) => s.id === app.stageId);
    throw new HiringInputError("already_moved", `Someone else moved this candidate${now ? ` to ${now.name}` : ""} first. Nothing was changed.`);
  }
  const target = app.definition.stages.find((s) => s.id === input.stageId);
  if (!target) {
    throw new HiringInputError("stage_not_available", "That stage was removed. Reload the page and try again.");
  }
  if (target.id === app.stageId) throw new HiringInputError("same_stage", `The candidate is already in ${target.name}.`);
  // E07-REQ-56, 57: a later stage of the role may go without a reason; a move back (or from a removed stage) may not.
  const reason = input.reason?.trim() ? input.reason.trim() : null;
  const from = app.definition.stages.findIndex((s) => s.id === app.stageId);
  const to = app.definition.stages.findIndex((s) => s.id === target.id);
  const forward = from >= 0 && to > from;
  if (!forward && reason === null) throw new HiringInputError("invalid_input", "Enter a reason.", { reason: "Enter a reason." });
  // E09-REQ-07: going forward the reason is an optional note of up to 300 characters; a move back keeps its required reason (up to 1,000).
  if (forward && reason !== null && reason.length > NOTE_MAX_LENGTH) throw new HiringInputError("invalid_input", NOTE_TOO_LONG, { reason: NOTE_TOO_LONG });
  await tx.update(schema.application).set({ stageId: target.id, updatedAt: new Date() }).where(eq(schema.application.id, applicationId));
  await appendHistoryTx(tx, {
    applicationId,
    actorUserId,
    kind: "stage_changed",
    fromValue: app.stageId,
    toValue: target.id,
    reason,
  });
  return { applicationId, roleId: app.roleId, fromStageId: app.stageId, toStageId: target.id };
}

export type OutcomeChange = { applicationId: string; roleId: string; stageId: string; outcome: ApplicationOutcome; decidedAt: Date };

/**
 * E02-REQ-29..31, 48, 56, AD-21: ends an open application as Declined, Withdrew
 * or Hired, with a reason; `decided_at` becomes now. An ended application is refused.
 * Hired passes the works-with-minors gate first (E06-REQ-26): the only place outside
 * imports that marks an application Hired. Imports are historical and not gated.
 */
export async function setOutcomeTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  outcome: ApplicationOutcome,
  reason: string,
  startDate?: string,
): Promise<OutcomeChange | null> {
  const app = await lockApplication(tx, applicationId);
  if (!app) return null;
  if (app.outcome) {
    throw new HiringInputError("application_ended", `This application is already ${outcomeLabel(app.outcome)}.`, undefined, {
      outcome: app.outcome,
    });
  }
  if (outcome === "hired") {
    if (!startDate) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { startDate: "Enter the start date." });
  }
  const now = new Date();
  await tx
    .update(schema.application)
    .set({ outcome, outcomeReason: reason, decidedAt: now, updatedAt: now })
    .where(eq(schema.application.id, applicationId));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: outcome, fromValue: app.stageId, toValue: outcome, reason });
  // E08-REQ-01, 09, AD-E8-1: the onboarding row and its history entry are saved with the hire.
  if (outcome === "hired" && startDate) await createOnboardingTx(tx, applicationId, actorUserId, startDate);
  return { applicationId, roleId: app.roleId, stageId: app.stageId, outcome, decidedAt: now };
}

export type Reopen = { applicationId: string; roleId: string; fromOutcome: ApplicationOutcome };

/**
 * E02-REQ-55, AD-21: clears a Declined or Withdrew outcome, its reason and
 * `decided_at`, with a reason. Hired is final; the role must be Open or On Hold.
 */
export async function reopenTx(tx: Tx, applicationId: string, actorUserId: string, reason: string): Promise<Reopen | null> {
  const app = await lockApplication(tx, applicationId);
  if (!app) return null;
  if (!app.outcome) throw new HiringInputError("not_ended", "This application is already open.");
  if (app.outcome === "hired") throw new HiringInputError("hired_final", "A hired application can't be reopened.");
  if (app.roleStatus !== "open" && app.roleStatus !== "on_hold") {
    throw new HiringInputError(
      "role_not_live",
      `This role is ${roleStatusLabel(app.roleStatus)}, so its applications can't be reopened.`,
      undefined,
      { status: app.roleStatus },
    );
  }
  await tx
    .update(schema.application)
    .set({ outcome: null, outcomeReason: null, decidedAt: null, noMessageAt: null, noMessageBy: null, updatedAt: new Date() })
    .where(eq(schema.application.id, applicationId));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "reopened", fromValue: app.outcome, toValue: null, reason });
  return { applicationId, roleId: app.roleId, fromOutcome: app.outcome };
}
