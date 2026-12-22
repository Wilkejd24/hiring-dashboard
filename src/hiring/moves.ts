import { desc, eq } from "drizzle-orm";
import * as z from "zod";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { REPLACED_RESUME } from "./documents";
import { ERASED } from "./erase";
import { appendHistoryTx } from "./history";
import { createOnboardingTx, startDateField } from "./onboarding";
import { HiringInputError } from "./errors";
import {
  applicationRatings,
  outcomeLabel,
  ratingLabel,
  roleStatusLabel,
  type ApplicationOutcome,
  type ApplicationRating,
  type HistoryKind,
  type RoleStatus,
  type VoteBody,
  type VoteOutcome,
  voteOutcomeLabel,
  voteOutcomes,
} from "./model";
import { currentVersionTx } from "./roles";
import { safeguardItemLabel, safeguardStateLabel } from "./safeguard-checklist";
import * as schema from "./schema";
import { stageLabel, stageLabelText, stepsOf, type SetupDefinition } from "./setup-definition";

/**
 * Ratings, stage moves, outcomes and reopening (E02-REQ-25..31, 48, 54..56,
 * AD-21), and the profile history (E02-REQ-32). Each operation takes an open
 * transaction and checks no app-role permission: callers reach them through
 * `src/access/moves.ts`. Each change appends its history entry in the same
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
 * Story 14 (E07-REQ-56..58): a move to a later stage of the application's own setup version needs no reason; a move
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
/** E08-REQ-01: Hired also needs the start date; every other outcome takes only the reason. */
export const hireSchema = z.object({ reason: reasonField, startDate: startDateField });

type LockedApplication = {
  id: string;
  roleId: string;
  roleStatus: RoleStatus;
  setupVersionId: string;
  stageId: string;
  outcome: ApplicationOutcome | null;
  rating: ApplicationRating | null;
  definition: SetupDefinition;
};

/** The application row, locked for the change, with its role status and own setup version. Null when unknown. */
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
      setupVersionId: schema.application.setupVersionId,
      stageId: schema.application.stageId,
      outcome: schema.application.outcome,
      rating: schema.application.rating,
    })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  if (!app || !role || app.roleId !== ref.roleId) return null;
  const [version] = await tx
    .select({ definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.id, app.setupVersionId));
  return { ...app, roleStatus: role.status, definition: version.definition };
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
 * E02-REQ-27, 28, 54, E02-UX-65: moves an open application to another stage of
 * its own setup version, with a reason. Ended applications, the same stage and
 * stages outside its version are refused.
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
    throw new HiringInputError("stage_not_available", "That stage isn't in this candidate's setup version. Reload the page and try again.");
  }
  if (target.id === app.stageId) throw new HiringInputError("same_stage", `The candidate is already in ${target.name}.`);
  // E07-REQ-56, 57: a later stage in the application's own version may go without a reason; a move back (or from a removed stage) may not.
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
    .set({ outcome: null, outcomeReason: null, decidedAt: null, updatedAt: new Date() })
    .where(eq(schema.application.id, applicationId));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "reopened", fromValue: app.outcome, toValue: null, reason });
  return { applicationId, roleId: app.roleId, fromOutcome: app.outcome };
}

/**
 * One history entry as the profile shows it (E02-UX-61..63). `from` and `to`
 * are display text: stage names (newest name, "vN" when removed), rating or
 * outcome labels, or the file name for document entries. Note entries carry
 * no text (E02-UX-63).
 */
export type HistoryItem = {
  /** A `document_removed` entry written by "Erase for good": no file name. */
  erasedDocument?: boolean;
  /** A `document_added` entry that replaced the resume. */
  replacedResume: boolean;
  id: string;
  occurredAt: Date;
  actorUserId: string | null;
  actorName: string | null;
  kind: HistoryKind;
  from: string | null;
  to: string | null;
  reason: string | null;
  /** Vote entries (story 3.4): which body voted; null for every other kind. */
  voteBody?: VoteBody | null;
  /** Vote entries only: the vote was recorded after the hire. */
  voteAfterHire?: boolean;
};

/** E05: message history entries carry the message's kind in `to_value`, never its text. */
const MESSAGE_KIND_LABELS: Record<string, string> = {
  update: "Update",
  decision: "Decision",
  acknowledgment: "Acknowledgment",
  applicant_link: "Application link",
  step_sent: "Step",
};

/** The way of a logged contact (Comms `contact_way`), copied here because Hiring never imports Comms; a test checks the keys match. */
export const CONTACT_WAY_LABELS: Record<string, string> = {
  phone: "phone",
  outside_email: "email outside the app",
  in_person: "in person",
  other: "other",
};

const STAGE_KINDS: ReadonlySet<HistoryKind> = new Set(["added", "imported", "applied", "stage_changed", "declined", "withdrew", "hired"]);

/** E02-REQ-32: the application's history from `application_history` (never audit events), newest first. */
export async function listHistoryTx(tx: Tx, applicationId: string): Promise<HistoryItem[]> {
  const [app] = await tx
    .select({ roleId: schema.application.roleId, setupVersionId: schema.application.setupVersionId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return [];
  const [own] = await tx
    .select({ version: schema.roleSetupVersion.version, definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.id, app.setupVersionId));
  const current = await currentVersionTx(tx, app.roleId);
  const allVersions = await tx
    .select({ definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.roleId, app.roleId))
    .orderBy(desc(schema.roleSetupVersion.version));
  const rows = await tx
    .select({
      id: schema.applicationHistory.id,
      occurredAt: schema.applicationHistory.occurredAt,
      actorUserId: schema.applicationHistory.actorUserId,
      actorName: user.name,
      kind: schema.applicationHistory.kind,
      fromValue: schema.applicationHistory.fromValue,
      toValue: schema.applicationHistory.toValue,
      reason: schema.applicationHistory.reason,
      subjectId: schema.applicationHistory.subjectId,
    })
    .from(schema.applicationHistory)
    .leftJoin(user, eq(user.id, schema.applicationHistory.actorUserId))
    .where(eq(schema.applicationHistory.applicationId, applicationId))
    .orderBy(desc(schema.applicationHistory.occurredAt), desc(schema.applicationHistory.id));

  const stage = (id: string | null) => (id ? stageLabelText(stageLabel(id, own, current)) : null);
  const rating = (v: string | null) => (v && (applicationRatings as readonly string[]).includes(v) ? ratingLabel(v as ApplicationRating) : null);
  const outcome = (v: string | null) => (v === "hired" || v === "declined" || v === "withdrew" ? outcomeLabel(v) : null);
  const voteOutcome = (v: string | null) => (v && (voteOutcomes as readonly string[]).includes(v) ? voteOutcomeLabel(v as VoteOutcome) : null);
  // Story 3.4: vote entries hold the vote id; the body comes from the vote row.
  const voteBodies = rows.some((r) => r.kind === "vote_recorded" || r.kind === "vote_corrected")
    ? new Map(
        (
          await tx
            .select({ id: schema.applicationVote.id, body: schema.applicationVote.body, afterHire: schema.applicationVote.enteredAfterHire })
            .from(schema.applicationVote)
            .where(eq(schema.applicationVote.applicationId, applicationId))
        ).map((v) => [v.id, { body: v.body, afterHire: v.afterHire }]),
      )
    : new Map<string, { body: VoteBody; afterHire: boolean }>();

  return rows.map((r) => {
    let from: string | null = null;
    let to: string | null = null;
    let voteBody: VoteBody | null = null;
    let voteAfterHire = false;
    const replacedResume = r.kind === "document_added" && r.reason === REPLACED_RESUME;
    const erasedDocument = r.kind === "document_removed" && r.reason === ERASED;
    if (r.kind === "rating_changed") {
      from = rating(r.fromValue);
      to = rating(r.toValue);
    } else if (r.kind === "reopened") {
      from = outcome(r.fromValue);
    } else if (r.kind === "declined" || r.kind === "withdrew" || r.kind === "hired") {
      from = stage(r.fromValue);
      to = outcome(r.toValue);
    } else if (r.kind === "document_added") {
      // `from` is set when the file replaced another one.
      from = r.fromValue;
      to = r.toValue;
    } else if (r.kind === "document_removed") {
      from = r.fromValue;
    } else if (r.kind === "step_sent" || r.kind === "step_submitted" || r.kind === "step_reopened") {
      // Story 4.3: `to_value` is the step id in the application's own version; shown by its title.
      // A step staff recorded may have joined the role after this candidate; a later version names it.
      const titled = [...stepsOf(own?.definition ?? { candidateSteps: [] }), ...allVersions.flatMap((v) => stepsOf(v.definition))];
      to = r.toValue ? (titled.find((s) => s.id === r.toValue)?.title ?? null) : null;
      // Set when staff corrected what they had added.
      from = r.fromValue;
    } else if (r.kind === "assessment_recorded") {
      // Story 4.4: `to_value` is the result's label ("DISC", "Other (MBTI)"), never the result itself.
      to = r.toValue;
    } else if (r.kind === "message_sent" || r.kind === "message_failed" || r.kind === "message_cancelled") {
      to = r.toValue ? (MESSAGE_KIND_LABELS[r.toValue] ?? null) : null;
    } else if (r.kind === "safeguard_check_updated") {
      // E06-REQ-25: from = the item, to = its new state (keys stored, labels shown).
      from = r.fromValue ? safeguardItemLabel(r.fromValue) : null;
      to = r.fromValue && r.toValue ? safeguardStateLabel(r.fromValue, r.toValue) : null;
    } else if (r.kind === "contact_corrected") {
      // Story 5.5: the compact old and new values ("date=2026-12-03;decision=no"), formatted by the card.
      from = r.fromValue;
      to = r.toValue;
    } else if (r.kind === "start_date_set" || r.kind === "start_date_changed") {
      // Epic 8 story 8.1: from and to are calendar dates (`YYYY-MM-DD`), formatted by the card.
      from = r.fromValue;
      to = r.toValue;
    } else if (r.kind === "contact_logged") {
      to = r.toValue ? (CONTACT_WAY_LABELS[r.toValue] ?? null) : null;
    } else if (r.kind === "vote_recorded" || r.kind === "vote_corrected") {
      from = voteOutcome(r.fromValue);
      to = voteOutcome(r.toValue);
      const vote = r.subjectId ? voteBodies.get(r.subjectId) : undefined;
      voteBody = vote?.body ?? null;
      voteAfterHire = vote?.afterHire ?? false;
    } else if (r.kind === "committee_feedback_added") {
      from = r.fromValue === "edited" ? "edited" : null;
    } else if (STAGE_KINDS.has(r.kind)) {
      from = stage(r.fromValue);
      to = stage(r.toValue);
    }
    return { id: r.id, occurredAt: r.occurredAt, actorUserId: r.actorUserId, actorName: r.actorName, kind: r.kind, from, to, reason: replacedResume || erasedDocument ? null : r.reason, replacedResume, erasedDocument, voteBody, voteAfterHire };
  });
}
