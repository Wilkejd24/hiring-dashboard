import type * as z from "zod";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import type { Permission } from "@/data/identity/permissions";
import { applicationIdSchema } from "@/data/hiring/candidates";
import type { ApplicationOutcome, ApplicationRating } from "@/data/hiring/model";
import {
  declineSchema,
  hireSchema,
  moveStageSchema,
  moveStageTx,
  ratingSchema,
  reasonSchema,
  reopenTx,
  setOutcomeTx,
  setRatingTx,
  type OutcomeChange,
  type RatingChange,
  type Reopen,
  type StageMove,
} from "@/data/hiring/moves";
import { chooseNoMessageTx } from "@/data/comms/no-message";
import type { Tx } from "@/data/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Ratings, stage moves, outcomes and reopening through the data access layer
 * (E02-REQ-25..31, 43, 48, 50, 54..56, AD-4). Ratings need `rating.set`;
 * moves, outcomes and reopening need `application.move` (hiring manager and
 * admin). Audit details hold ids and enum values only — never the reason (AD-15).
 */

const invalid = <T>(error: z.ZodError) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/** Permission first (so a refused attempt is recorded even with bad input), then validation, then the change. */
async function gated<T, I, R extends { applicationId: string }>(
  actor: Actor | null,
  opts: {
    permission: Permission;
    action: string;
    applicationId: string;
    schema: z.ZodType<I>;
    input: unknown;
    details: (r: R) => Record<string, unknown>;
    run: (tx: Tx, input: I, actorUserId: string) => Promise<R | null>;
    /** A result that changed nothing: returned without an event. */
    unchanged?: (r: R) => boolean;
    result: (r: R) => T;
  },
): Promise<ActionResult<T>> {
  const refused = await permissionFirst<T>(actor, opts.permission, opts.action, { type: "application", id: opts.applicationId });
  if (refused) return refused;
  const parsed = opts.schema.safeParse(opts.input);
  if (!parsed.success) return invalid(parsed.error);
  if (!applicationIdSchema.safeParse(opts.applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let same: R | null = null;
    const done = await withAccess<R | null>(
      actor,
      { permission: opts.permission, action: opts.action, record: { type: "application", id: opts.applicationId }, details: opts.details },
      async (tx, a) => {
        // Story 6.11: an archived candidate is not moved (the rating stays settable).
        if (opts.permission === "application.move") await assertNotArchivedTx(tx, opts.applicationId);
        const r = await opts.run(tx, parsed.data, a.userId);
        if (r && opts.unchanged?.(r)) {
          same = r;
          return null;
        }
        return r;
      },
    );
    const value = done ?? same;
    return value ? ok(opts.result(value)) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E02-REQ-25, E02-UX-57, 58: sets the rating, or clears it with null.
 * Event `application.rated` with from and to; the same rating records nothing.
 */
export function setRating(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
): Promise<ActionResult<{ changed: boolean; rating: ApplicationRating | null }>> {
  return gated(actor, {
    permission: "rating.set",
    action: "application.rated",
    applicationId,
    schema: ratingSchema,
    input,
    details: (r: RatingChange) => ({ roleId: r.roleId, from: r.from, to: r.to }),
    run: (tx, i, userId) => setRatingTx(tx, applicationId, userId, i.rating, i.note ?? null),
    unchanged: (r) => !r.changed,
    result: (r) => ({ changed: r.changed, rating: r.to }),
  });
}

/** E02-REQ-27, 28, 54, E07-REQ-56..58: moves to another stage of the application's own version; a reason is needed for a move back, optional going forward. Event `application.stage_changed`. */
export function moveStage(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ stageId: string }>> {
  return gated(actor, {
    permission: "application.move",
    action: "application.stage_changed",
    applicationId,
    schema: moveStageSchema,
    input,
    details: (r: StageMove) => ({ roleId: r.roleId, fromStageId: r.fromStageId, toStageId: r.toStageId }),
    run: (tx, i, userId) => moveStageTx(tx, applicationId, userId, i),
    result: (r) => ({ stageId: r.toStageId }),
  });
}

const OUTCOME_ACTIONS: Record<ApplicationOutcome, string> = {
  declined: "application.declined",
  withdrew: "application.withdrew",
  hired: "application.hired",
};

/**
 * E02-REQ-29, 30: Declined with a reason; `decided_at` set. With `noMessage`, the choice to send nothing is saved in the
 * same transaction (refused, and nothing declined, if it can't be). Event `application.declined`.
 */
export function declineApplication(actor: Actor | null, applicationId: string, input: unknown) {
  return gated(actor, {
    permission: "application.move",
    action: OUTCOME_ACTIONS.declined,
    applicationId,
    schema: declineSchema,
    input,
    details: (r: OutcomeChange & { noMessage?: boolean }) => ({ roleId: r.roleId, stageId: r.stageId, outcome: r.outcome, ...(r.noMessage ? { noMessage: true } : {}) }),
    run: async (tx, i, userId) => {
      const r = await setOutcomeTx(tx, applicationId, userId, "declined", i.reason);
      if (r && i.noMessage) await chooseNoMessageTx(tx, applicationId, userId, r.decidedAt);
      return r ? { ...r, noMessage: i.noMessage } : null;
    },
    result: (r) => ({ outcome: r.outcome, decidedAt: r.decidedAt }),
  });
}

/** E02-REQ-31, 56: Withdrew with the candidate's reason. Event `application.withdrew`. */
export function recordWithdrawal(actor: Actor | null, applicationId: string, input: unknown) {
  return gated(actor, {
    permission: "application.move",
    action: OUTCOME_ACTIONS.withdrew,
    applicationId,
    schema: reasonSchema,
    input,
    details: (r: OutcomeChange) => ({ roleId: r.roleId, stageId: r.stageId, outcome: r.outcome }),
    run: (tx, i, userId) => setOutcomeTx(tx, applicationId, userId, "withdrew", i.reason),
    result: (r) => ({ outcome: r.outcome, decidedAt: r.decidedAt }),
  });
}

/**
 * E02-REQ-48, E08-REQ-01..03: Hired with a reason and a start date, refused while a works-with-minors checklist is
 * incomplete (E06-REQ-26). Saves the onboarding row with the hire. Event `application.hired` with the start date.
 */
export function recordHire(actor: Actor | null, applicationId: string, input: unknown) {
  return gated(actor, {
    permission: "application.move",
    action: OUTCOME_ACTIONS.hired,
    applicationId,
    schema: hireSchema,
    input,
    details: (r: OutcomeChange & { startDate: string }) => ({ roleId: r.roleId, stageId: r.stageId, outcome: r.outcome, startDate: r.startDate }),
    run: async (tx, i, userId) => {
      const r = await setOutcomeTx(tx, applicationId, userId, "hired", i.reason, i.startDate);
      return r ? { ...r, startDate: i.startDate } : null;
    },
    result: (r) => ({ outcome: r.outcome, decidedAt: r.decidedAt }),
  });
}

/**
 * E02-REQ-55: clears a Declined or Withdrew outcome (and `decided_at`) with a
 * reason, only while the role is Open or On Hold. Event `application.reopened`.
 */
export function reopenApplication(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ reopened: true }>> {
  return gated(actor, {
    permission: "application.move",
    action: "application.reopened",
    applicationId,
    schema: reasonSchema,
    input,
    details: (r: Reopen) => ({ roleId: r.roleId, fromOutcome: r.fromOutcome }),
    run: (tx, i, userId) => reopenTx(tx, applicationId, userId, i.reason),
    result: () => ({ reopened: true as const }),
  });
}
