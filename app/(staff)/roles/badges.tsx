import {
  originLabel,
  outcomeLabel,
  ratingLabel,
  roleStatusLabel,
  type ApplicationOrigin,
  type ApplicationOutcome,
  type ApplicationRating,
  type RoleStatus,
} from "@/src/hiring/model";
import type { StageLabel } from "@/src/hiring/setup-definition";
import { chipClass } from "@/app/ui/chip";
import { Star } from "@/app/ui/icons";

/** Badges carry their meaning in words (EXPERIENCE.md: Component patterns, Accessibility floor); the colour is a second signal (DESIGN.md "Chip"). */
const STATUS_CLASS: Record<RoleStatus, string> = {
  open: chipClass("success"),
  on_hold: chipClass("warning"),
  draft: chipClass("neutral"),
  filled: chipClass("neutral"),
  closed: chipClass("neutral"),
};

/**
 * E05-REQ-26, 27 (INV-5): the warning chip for applications with no contact for
 * 14+ days. The words carry the meaning, never the colour alone.
 */
export const NO_CONTACT_CHIP = chipClass("warning");

/** Story 9.1 (E09-REQ-01, 03): the one shared "Not opened" marker, on the role list and the roles home. */
export const NOT_OPENED_CHIP = chipClass("info");

export function RoleStatusBadge({ status }: { status: RoleStatus }) {
  return (
    <span className={STATUS_CLASS[status]} data-testid="role-status">
      {roleStatusLabel(status)}
    </span>
  );
}

export function FlagBadges({ ministerial, worksWithMinors }: { ministerial: boolean; worksWithMinors: boolean }) {
  return (
    <>
      {ministerial ? <span className={chipClass("neutral")}>Ministerial</span> : null}
      {worksWithMinors ? <span className={chipClass("neutral")}>Works with minors</span> : null}
    </>
  );
}

export function OriginBadge({ origin }: { origin: ApplicationOrigin }) {
  return (
    <span className={chipClass("neutral")} data-testid="origin-badge">
      {originLabel(origin)}
    </span>
  );
}

const OUTCOME_CLASS: Record<ApplicationOutcome, string> = {
  declined: chipClass("danger"),
  withdrew: chipClass("neutral"),
  hired: chipClass("success"),
};

/** `detail` follows the label after a "·" (story 8.1: "Hired · starts Jan 5"). */
export function OutcomeBadge({ outcome, detail }: { outcome: ApplicationOutcome; detail?: string }) {
  return (
    <span className={OUTCOME_CLASS[outcome]}>
      {outcomeLabel(outcome)}
      {detail ? ` · ${detail}` : ""}
    </span>
  );
}

const RATING_CLASS: Record<ApplicationRating, string> = {
  top_candidate: chipClass("accent"),
  strong: chipClass("success"),
  maybe: chipClass("warning"),
  not_a_fit: chipClass("neutral"),
};

export function RatingBadge({ rating }: { rating: ApplicationRating | null }) {
  if (!rating) return <span className="text-text-muted">—</span>;
  return (
    <span className={RATING_CLASS[rating]}>
      {rating === "top_candidate" ? <Star size={12} /> : null}
      {ratingLabel(rating)}
    </span>
  );
}

/** A stage by its newest name; a removed stage shows its own version's name and a "vN" tag (AD-13). */
export function StageName({ stage }: { stage: StageLabel }) {
  return (
    <span data-testid="stage-name">
      {stage.name}
      {stage.versionTag !== null ? (
        <>
          {" "}
          <span
            className={chipClass("neutral")}
            title={`From setup version ${stage.versionTag}. This stage was removed in a later version.`}
          >
            v{stage.versionTag}
          </span>
        </>
      ) : null}
    </span>
  );
}

/** Story 7.5 (E07-REQ-68): one Needs-you reason as a chip; the words carry the meaning. */
export function NeedsYouChip({ label }: { label: string }) {
  return (
    <span className={chipClass("accent")} data-testid="needs-you-chip">
      {label}
    </span>
  );
}
