"use client";

import { assessmentKeys } from "@/data/hiring/assessments";
import { AssessmentCard } from "./assessment-card";

/**
 * E04-REQ-25, 34, 35 (PRD D2): the five optional assessments' fields, one
 * component for the application form, the assessments step on `/my` and the
 * staff Record dialog (AD-E4-6). Field names stay `a_<key>_<field>`
 * (`data/hiring/assessments.ts`), so a plain FormData carries them and the
 * server checks are unchanged.
 *
 * Look (UX assessments review, 2026-12-16): a card per assessment with a
 * badge, a one-line "what this is" and an "Added" state with a short summary;
 * Enneagram and DISC are tap-to-pick chips, Working Genius is two picks per
 * group, CliftonStrengths is five ranked picks that hide themes already
 * chosen. Every control is at least 44px tall (E04-REQ-14).
 */

export type AssessmentProps = {
  /** Prefix for element ids, unique on the page. */
  idPrefix: string;
  /** Field messages keyed by field (or list) name. */
  errors: Record<string, string>;
  /** Starting values by field name (a draft on `/my`, the staff Correct dialog). */
  defaults?: Record<string, string>;
  /** Offer a result file per assessment (not in the staff dialog). */
  withFiles?: boolean;
  /** Offer the Notes field. Applicants don't see it (hiring manager, 2026-12-16); the staff dialog keeps it. */
  withNotes?: boolean;
};

/** All five, each in its own collapsible card (closed until opened, or opened by a message or a restored value). */
export function AssessmentFields(props: AssessmentProps) {
  return (
    <div className="flex flex-col gap-2">
      {assessmentKeys.map((key) => (
        <AssessmentCard key={key} {...props} assessment={key} />
      ))}
    </div>
  );
}

/** The posted text fields of the assessments in a form (for drafts and the staff action). */
export function assessmentValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of new FormData(form).entries()) {
    if (typeof value === "string" && key.startsWith("a_") && value !== "") out[key] = value;
  }
  return out;
}

/** Kept here for the callers that import it with the fields. */
export { dropEmptyFiles } from "@/data/hiring/form-files";
