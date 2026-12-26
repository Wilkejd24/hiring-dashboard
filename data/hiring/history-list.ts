// Lists an application's history as the profile shows it.

import { desc, eq } from "drizzle-orm";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { REPLACED_RESUME } from "./documents";
import { ERASED } from "./erase";
import {
  applicationRatings,
  outcomeLabel,
  ratingLabel,
  type ApplicationRating,
  type HistoryKind,
} from "./model";
import { type VoteBody, type VoteOutcome, voteOutcomeLabel, voteOutcomes } from "./vote-model";
import { safeguardItemLabel, safeguardStateLabel } from "./safeguard-checklist";
import * as schema from "./schema";
import { stageLabel, stepsOf } from "./setup-definition";

/**
 * One history entry as the profile shows it (E02-UX-61..63). `from` and `to`
 * are display text: stage names (newest name), rating or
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
  const allVersions = await tx
    .select({ id: schema.roleSetupVersion.id, version: schema.roleSetupVersion.version, definition: schema.roleSetupVersion.definition })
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

  // History keeps the name a removed stage had.
  const stage = (id: string | null) => (id ? stageLabel(id, allVersions).name : null);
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
      // The title in the application's own version first: steps stay as the applicant got them (AD-5).
      const titled = [...allVersions.filter((v) => v.id === app.setupVersionId), ...allVersions].flatMap((v) => stepsOf(v.definition));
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
