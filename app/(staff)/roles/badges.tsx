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

/** Badges carry their meaning in words (EXPERIENCE.md: Component patterns, Accessibility floor). */
const BASE = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold";

const STATUS_CLASS: Record<RoleStatus, string> = {
  open: "border-sage bg-sage text-white",
  on_hold: "border-wheat bg-wheat text-charcoal",
  draft: "border-dashed border-charcoal text-charcoal",
  filled: "border-charcoal bg-charcoal text-white",
  closed: "border-charcoal text-charcoal",
};

/**
 * E05-REQ-26, 27 (INV-5): the Wheat warning chip for applications with no
 * contact for 14+ days. Charcoal text on a light Wheat fill; the words carry
 * the meaning, never the colour alone.
 */
export const NO_CONTACT_CHIP = `${BASE} border-[#a88f5c] bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] text-charcoal`;

/** Story 9.1 (E09-REQ-01, 03): the one shared "Not opened" marker, on the role list and the roles home. */
export const NOT_OPENED_CHIP = `${BASE} border-[#a88f5c] bg-white text-espresso`;

export function RoleStatusBadge({ status }: { status: RoleStatus }) {
  return (
    <span className={`${BASE} ${STATUS_CLASS[status]}`} data-testid="role-status">
      {roleStatusLabel(status)}
    </span>
  );
}

export function FlagBadges({ ministerial, worksWithMinors }: { ministerial: boolean; worksWithMinors: boolean }) {
  return (
    <>
      {ministerial ? <span className={`${BASE} border-espresso text-espresso`}>Ministerial</span> : null}
      {worksWithMinors ? <span className={`${BASE} border-espresso text-espresso`}>Works with minors</span> : null}
    </>
  );
}

export function OriginBadge({ origin }: { origin: ApplicationOrigin }) {
  return (
    <span className={`${BASE} border-alabaster bg-porcelain text-espresso`} data-testid="origin-badge">
      {originLabel(origin)}
    </span>
  );
}

const OUTCOME_CLASS: Record<ApplicationOutcome, string> = {
  declined: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,white)] text-[#7d4033]",
  withdrew: "border-[#5f7472] bg-[color-mix(in_srgb,var(--ccc-seafoam)_25%,white)] text-[#3f4f4d]",
  hired: "border-sage bg-sage text-white",
};

/** `detail` follows the label after a "·" (story 8.1: "Hired · starts Jan 5"). */
export function OutcomeBadge({ outcome, detail }: { outcome: ApplicationOutcome; detail?: string }) {
  return (
    <span className={`${BASE} ${OUTCOME_CLASS[outcome]}`}>
      {outcomeLabel(outcome)}
      {detail ? ` · ${detail}` : ""}
    </span>
  );
}

const RATING_CLASS: Record<ApplicationRating, string> = {
  top_candidate: "border-terracotta bg-terracotta text-white",
  strong: "border-sage text-sage",
  maybe: "border-[#9c8659] bg-[color-mix(in_srgb,var(--ccc-wheat)_25%,white)] text-[#6e5d3a]",
  not_a_fit: "border-[#8b8885] text-[#5e5b58]",
};

export function RatingBadge({ rating }: { rating: ApplicationRating | null }) {
  if (!rating) return <span className="text-[#6d6a66]">—</span>;
  return <span className={`${BASE} ${RATING_CLASS[rating]}`}>{ratingLabel(rating)}</span>;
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
            className={`${BASE} px-1.5`}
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
    <span className={`${BASE} border-terracotta bg-[color-mix(in_srgb,var(--ccc-terracotta)_12%,white)] text-espresso`} data-testid="needs-you-chip">
      {label}
    </span>
  );
}
