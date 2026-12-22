import { churchDate } from "@/src/core/church-date";
import { addDays } from "./start-date";

/**
 * Hiring values shared by the schema, the operations and the pages. Kept free
 * of database imports so client components can use it.
 */

/** E02-REQ-03: every role is in exactly one of these. */
export const roleStatuses = ["draft", "open", "on_hold", "filled", "closed"] as const;
export type RoleStatus = (typeof roleStatuses)[number];

/** E02-REQ-46: the role status diagram. Anything not listed is refused. */
export const ROLE_STATUS_CHANGES: Readonly<Record<RoleStatus, readonly RoleStatus[]>> = {
  draft: ["open"],
  open: ["on_hold", "filled", "closed"],
  on_hold: ["open", "closed"],
  closed: ["open"],
  filled: [],
};

export function canChangeRoleStatus(from: RoleStatus, to: RoleStatus): boolean {
  return ROLE_STATUS_CHANGES[from].includes(to);
}

/** E02-REQ-41: Filled and Closed need the emailed-attachment count. */
export function needsAttachmentCount(status: RoleStatus): boolean {
  return status === "filled" || status === "closed";
}

/** E02-REQ-47: candidates are added by hand only to Open and On Hold roles. */
export function acceptsCandidates(status: RoleStatus): boolean {
  return status === "open" || status === "on_hold";
}

/** E02-REQ-33 (decided 2026-12-14): imports go into any role past Draft, including Filled and Closed. */
export function acceptsImport(status: RoleStatus): boolean {
  return status !== "draft";
}

/**
 * E04-REQ-02, 03 (AD-E4-8): a role is listed on `/jobs` and takes online
 * applications only while Open with "Take applications online" on.
 */
export function isListed(role: { status: RoleStatus; takesApplications: boolean; applyBy?: string | null }, today: string): boolean {
  return role.status === "open" && role.takesApplications && (role.applyBy == null || role.applyBy >= today);
}

/** E13-REQ-22: Open, takes applications online, and the apply-by date is before `today` (a church date, `YYYY-MM-DD`). */
export function applyByPassed(role: { status: RoleStatus; takesApplications: boolean; applyBy?: string | null }, today: string): boolean {
  return role.status === "open" && role.takesApplications && role.applyBy != null && role.applyBy < today;
}

export const PAY_UNITS = [
  { value: "hour", label: "per hour", phrase: "an hour" },
  { value: "week", label: "per week", phrase: "a week" },
  { value: "month", label: "per month", phrase: "a month" },
  { value: "year", label: "per year", phrase: "a year" },
] as const;
export type PayUnit = (typeof PAY_UNITS)[number]["value"];

function dollars(amount: number): string {
  const whole = Number.isInteger(amount);
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** E13-REQ-21: "$18–$22 an hour", "$52,000 a year", "$18.50 an hour"; null when no pay is set. */
export function formatPay(pay: { min: number | null; max: number | null; unit: string | null }): string | null {
  const unit = PAY_UNITS.find((u) => u.value === pay.unit);
  if (pay.min == null || !unit) return null;
  const range = pay.max != null && pay.max !== pay.min ? `${dollars(pay.min)}–${dollars(pay.max)}` : dollars(pay.min);
  return `${range} ${unit.phrase}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** E13-REQ-21: "Jan 15, 2027" for a `YYYY-MM-DD` date, or null. */
export function formatDate(value: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${month} ${Number(m[3])}, ${m[1]}` : null;
}

/** E13-REQ-21: "Apply by Jan 15, 2027", or null when no date is set. */
export function formatApplyBy(value: string | null | undefined): string | null {
  const text = formatDate(value);
  return text ? `Apply by ${text}` : null;
}

/** E04-REQ-01: the longest public description kept (plain text, line breaks kept). */
/** The one line under a role's title on its `/jobs` card. */
export const LISTING_HOOK_MAX_LENGTH = 160;

/** The line under a job's title: the role's own, else the AI-written one (./role-posts.ts), else none. */
export const shownHook = (own: string | null, written: string | null): string | null => own?.trim() || written?.trim() || null;

export const PUBLIC_DESCRIPTION_MAX_LENGTH = 5000;

/** E11-REQ-05: the fixed employment types, in menu order, with the labels shown to people. */
export const EMPLOYMENT_TYPES = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "temporary", label: "Temporary" },
  { value: "internship", label: "Internship" },
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number]["value"];

/** The label for a stored employment type, or null when unset or unknown. */
export function employmentTypeLabel(value: string | null | undefined): string | null {
  return EMPLOYMENT_TYPES.find((t) => t.value === value)?.label ?? null;
}

/** E11-REQ-05: the longest department or location kept. */
export const LISTING_FIELD_MAX_LENGTH = 80;

/**
 * E04-REQ-04 (story 4.1): the fixed hiring process shown before Submit and in
 * the acknowledgment. Story 4.3 adds the role's own candidate steps.
 */
export const HIRING_PROCESS: readonly { key: "apply" | "review" | "interviews" | "committee" | "consistory"; title: string; detail: string }[] = [
  { key: "apply", title: "You apply", detail: "We email you right away to confirm we have your application." },
  { key: "review", title: "We review", detail: "The hiring manager reads every application." },
  { key: "interviews", title: "Interviews", detail: "Candidates who fit the role are invited to interview." },
  { key: "committee", title: "Personnel committee", detail: "Finalists meet the personnel committee." },
  { key: "consistory", title: "Consistory", detail: "The consistory approves the hire. We let every applicant know the outcome." },
];

/** The hiring process after the application itself (the acknowledgment's "What happens next"). */
export const HIRING_PROCESS_AFTER_APPLYING = HIRING_PROCESS.filter((p) => p.key !== "apply");

const ROLE_STATUS_LABELS: Record<RoleStatus, string> = {
  draft: "Draft",
  open: "Open",
  on_hold: "On hold",
  filled: "Filled",
  closed: "Closed",
};

export function roleStatusLabel(status: RoleStatus): string {
  return ROLE_STATUS_LABELS[status];
}

/** AD-14: how the application came in. `source` is the separate free-text field. */
export const applicationOrigins = ["added", "imported", "applied"] as const;
export type ApplicationOrigin = (typeof applicationOrigins)[number];

const ORIGIN_LABELS: Record<ApplicationOrigin, string> = { added: "Added", imported: "Imported", applied: "Applied" };
export function originLabel(origin: ApplicationOrigin): string {
  return ORIGIN_LABELS[origin];
}

export const applicationOutcomes = ["hired", "declined", "withdrew"] as const;
export type ApplicationOutcome = (typeof applicationOutcomes)[number];

const OUTCOME_LABELS: Record<ApplicationOutcome, string> = { hired: "Hired", declined: "Declined", withdrew: "Withdrew" };
export function outcomeLabel(outcome: ApplicationOutcome): string {
  return OUTCOME_LABELS[outcome];
}

/** In sort order (E02-UX-26): Top candidate first, no rating last. */
export const applicationRatings = ["top_candidate", "strong", "maybe", "not_a_fit"] as const;
export type ApplicationRating = (typeof applicationRatings)[number];

const RATING_LABELS: Record<ApplicationRating, string> = {
  top_candidate: "Top candidate",
  strong: "Strong",
  maybe: "Maybe",
  not_a_fit: "Not a fit",
};
export function ratingLabel(rating: ApplicationRating): string {
  return RATING_LABELS[rating];
}

/**
 * AD-15: the whole history kind list, created at once so stories 2.2 and 2.3 add no enum values.
 * AD-30: every Epic 3 kind is appended by story 3.1 (migration 0014), in this order.
 */
export const historyKinds = [
  "added",
  "imported",
  "applied",
  "stage_changed",
  "declined",
  "withdrew",
  "hired",
  "reopened",
  "rating_changed",
  "note_added",
  "note_edited",
  "document_added",
  "document_removed",
  // Epic 5 (migration 0012_messages): a message sent or failed, and a logged contact (story 5.3).
  "message_sent",
  "message_failed",
  "contact_logged",
  // Epic 4 (story 4.1 adds all five at once; 4.3 and 4.4 use the step kinds).
  "step_sent",
  "step_submitted",
  "step_reopened",
  "assessment_recorded",
  // Epic 3 (migration 0014_candidate_writeup, AD-30): every Epic 3 kind at once.
  "writeup_updated",
  "writeup_drafted_ai",
  "shared",
  "unshared",
  "committee_feedback_added",
  "vote_recorded",
  "vote_corrected",
  // Epic 6 (story 6.5, migration 0022_role_safeguards): a works-with-minors checklist item changed.
  "safeguard_check_updated",
  // Story 6.11 (migration 0026_archive): the person was archived or unarchived (one entry per application).
  "archived",
  "unarchived",
  // Epic 5 story 5.5 (migration 0028): a logged contact's date or decision tick corrected (D12).
  "contact_corrected",
  // Epic 8 story 8.1 (migration 0029_onboarding): the start date set with Hired, and later moved (AD-E8).
  "start_date_set",
  "start_date_changed",
  // Epic 8 story 8.4 (migration 0032_onboarding_tasks): ids and enums only; task titles live on the task.
  "onboarding_started",
  "onboarding_task_done",
  "onboarding_task_skipped",
  "onboarding_cancelled",
  // Epic 8 story 8.6 (migration 0035_new_hire_details): the new hire corrected their details; no values, ever.
  "onboarding_details_corrected",
  // Epic 9 story 9.4 cleanup (E09-REQ-12, AD-E9-4; migration 0040_message_cancelled): a held message cancelled; kind in to_value.
  "message_cancelled",
] as const;
export type HistoryKind = (typeof historyKinds)[number];

/** D3 (E04-REQ-18): a personal link keeps working this long after the application's outcome. */
export const APPLICANT_LINK_DAYS_AFTER_OUTCOME = 30;
const APPLICANT_LINK_GRACE_MS = APPLICANT_LINK_DAYS_AFTER_OUTCOME * 24 * 60 * 60 * 1000;

/**
 * D3 (E04-REQ-18, AD-E4-2): an application's personal link works while the
 * application has no outcome, or its outcome was decided at most 30 days ago.
 */
export function applicantLinkAlive(
  application: { outcome: ApplicationOutcome | null; decidedAt: Date | null; onboarding?: { startDate: string; status: string } | null },
  now: Date = new Date(),
): boolean {
  // Epic 8 (AD-E8-7, D13): a Hired application with onboarding keeps its link until the end of the start date + 30 days
  // (church time); cancelling the onboarding ends it.
  if (application.outcome === "hired" && application.onboarding) {
    if (application.onboarding.status === "cancelled") return false;
    return churchDate(now) <= addDays(application.onboarding.startDate, WELCOME_LINK_DAYS_AFTER_START);
  }
  if (application.outcome === null) return true;
  if (!application.decidedAt) return false;
  return now.getTime() - application.decidedAt.getTime() <= APPLICANT_LINK_GRACE_MS;
}

/** E08-REQ-38: the welcome link works this many days after the start date. */
export const WELCOME_LINK_DAYS_AFTER_START = 30;

/** E03-REQ-07: the most characters each candidate writeup text may hold (also a check on `candidate_writeup`). */
export const WRITEUP_TEXT_MAX = 10_000;

/** E03-REQ-02 (hiring manager's answer, 2026-12-15): the four writeup texts, in the order the profile shows them. */
export const writeupParts = ["summary", "strengths", "concerns", "questions"] as const;
export type WriteupPart = (typeof writeupParts)[number];

export const WRITEUP_PART_LABELS: Readonly<Record<WriteupPart, string>> = {
  summary: "Summary of the candidate",
  strengths: "What we like about them",
  concerns: "Concerns we still have",
  questions: "Specific questions we still need answered",
};

/** E03-REQ-39: committee feedback limits (also checks on `committee_feedback`). */
export const FEEDBACK_SOURCE_MAX = 120;
export const FEEDBACK_BODY_MAX = 5_000;

/** E03-REQ-42, 43 (AD-29): who voted. */
export const voteBodies = ["committee", "consistory"] as const;
export type VoteBody = (typeof voteBodies)[number];

/** E03-REQ-42, 43: committee ⇒ recommended or declined; consistory ⇒ approved or declined (a check on `application_vote`). */
export const voteOutcomes = ["recommended", "approved", "declined"] as const;
export type VoteOutcome = (typeof voteOutcomes)[number];

export const VOTE_OUTCOMES_BY_BODY: Readonly<Record<VoteBody, readonly VoteOutcome[]>> = {
  committee: ["recommended", "declined"],
  consistory: ["approved", "declined"],
};

/** E03-REQ-50: the longest vote note; E03-REQ-45: the longest correction reason. */
export const VOTE_NOTE_MAX = 2_000;
export const VOTE_CORRECTION_REASON_MAX = 500;

const VOTE_BODY_LABELS: Record<VoteBody, string> = { committee: "Committee", consistory: "Consistory" };
export function voteBodyLabel(body: VoteBody): string {
  return VOTE_BODY_LABELS[body];
}

const VOTE_OUTCOME_LABELS: Record<VoteOutcome, string> = { recommended: "Recommended", approved: "Approved", declined: "Declined" };
export function voteOutcomeLabel(outcome: VoteOutcome): string {
  return VOTE_OUTCOME_LABELS[outcome];
}

/** E03-REQ-48: an application's current vote per body (null when none). */
export type CurrentVote = { outcome: VoteOutcome; decidedOn: string };
export type CurrentVotes = Record<VoteBody, CurrentVote | null>;
