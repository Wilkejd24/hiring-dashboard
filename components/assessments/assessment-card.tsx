"use client";

// One assessment as a card that opens and closes, with its badge, name and summary.

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "@/components/icons/icons";
import { assessmentLabel, CLIFTON_TOP, type AssessmentKey } from "@/data/hiring/assessments";
import type { AssessmentProps } from "./assessment-fields";
import { OneAssessment } from "./one-assessment";

const ABOUT: Record<AssessmentKey, string> = {
  enneagram: "Nine personality types, often with a wing.",
  disc: "Four behaviour styles: D, I, S and C.",
  working_genius: "Six kinds of work: your geniuses, competencies and frustrations.",
  clifton_strengths: `Your top ${CLIFTON_TOP} of 34 talent themes.`,
  other: "Any other assessment you'd like to share.",
};

/** Badge text and tint pair (DESIGN.md avatar tints, `--avatar-N-*`) per assessment. */
const BADGE: Record<AssessmentKey, { text: string; className: string }> = {
  enneagram: { text: "9", className: "bg-(--avatar-1-bg) text-(--avatar-1-text)" },
  disc: { text: "DI", className: "bg-(--avatar-2-bg) text-(--avatar-2-text)" },
  working_genius: { text: "WG", className: "bg-(--avatar-3-bg) text-(--avatar-3-text)" },
  clifton_strengths: { text: "CS", className: "bg-(--avatar-4-bg) text-(--avatar-4-text)" },
  other: { text: "+", className: "bg-(--avatar-5-bg) text-(--avatar-5-text)" },
};

/** True when any message belongs to the assessment (so its section opens). */
const hasError = (errors: Record<string, string>, key: AssessmentKey) => Object.keys(errors).some((k) => k.startsWith(`a_${key}_`));
/** True when a starting value belongs to the assessment (so its section opens). */
const hasDefault = (defaults: Record<string, string>, key: AssessmentKey) => Object.entries(defaults).some(([k, v]) => k.startsWith(`a_${key}_`) && v !== "");

const NO_DEFAULTS: Record<string, string> = {};

/** One assessment as a card: badge, name, "what this is" or its summary, and an Added chip. */
export function AssessmentCard({ assessment, ...props }: AssessmentProps & { assessment: AssessmentKey }) {
  const { errors } = props;
  const defaults = props.defaults ?? NO_DEFAULTS;
  const [summary, setSummary] = useState<string | null>(null);
  const ref = useRef<HTMLDetailsElement>(null);
  const invalid = hasError(errors, assessment);
  // Opened by a message (after a refused submit) or by restored values; the applicant can close it again.
  useEffect(() => {
    if ((invalid || hasDefault(defaults, assessment)) && ref.current) ref.current.open = true;
  }, [invalid, defaults, assessment]);
  const badge = BADGE[assessment];
  const label = assessmentLabel(assessment);
  return (
    <details
      ref={ref}
      className={`group rounded-(--radius-lg) border bg-surface shadow-card ${invalid ? "border-danger-solid" : summary ? "border-accent/40" : "border-border"}`}
      data-testid={`assessment-${assessment}`}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-(--radius-lg) px-3 py-2.5 hover:bg-surface-subtle [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-(--radius) text-sm font-bold ${badge.className}`}>
          {badge.text}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold text-text" data-testid="assessment-name">
            {label}
          </span>
          <span className={`line-clamp-2 break-words text-sm ${summary ? "font-semibold text-accent-soft-text" : "text-text-muted"}`} data-testid="assessment-summary">
            {summary ?? ABOUT[assessment]}
          </span>
        </span>
        {summary ? (
          <span className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-success-bg px-2 text-xs font-semibold text-success-text">
            <Check size={12} />
            Added
          </span>
        ) : (
          <span className="shrink-0 text-sm font-semibold text-accent group-open:hidden">Add</span>
        )}
        <ChevronDown size={16} className="shrink-0 text-text-faint transition-transform duration-[120ms] group-open:rotate-180" />
      </summary>
      <div className="border-t border-divider px-3 pb-4 pt-3">
        <OneAssessment {...props} assessment={assessment} onPicks={setSummary} />
      </div>
    </details>
  );
}
