/** Story 26.2: the parts of the offboarding list and who does a step, for the server and the browser. */

import { JOB_TITLES, jobs, type Job } from "@/data/hiring/onboarding-labels";

export const stepParts = ["know", "collect", "turn_off", "week_after", "later"] as const;
export type StepPart = (typeof stepParts)[number];

export const PART_TITLES: Record<StepPart, string> = {
  know: "As soon as you know",
  collect: "Last day: collect",
  turn_off: "Last day: turn off",
  week_after: "The week after",
  later: "Three months later",
};

/** Office, Tech and Payroll are named where the onboarding labels are, which the browser reads with no imports. */
export { JOB_TITLES, jobs, type Job };
export const isJob = (value: string): value is Job => (jobs as readonly string[]).includes(value);

/** `portal_admin` is only the portal's own "Staff portal" step: it can't be chosen for another. */
export const stepWhos = ["supervisor", ...jobs, "user", "leaver", "portal_admin"] as const;
export type StepWho = (typeof stepWhos)[number];
export const chosenWhos = ["supervisor", ...jobs, "user", "leaver"] as const;

export const WHO_LABELS: Record<StepWho, string> = { supervisor: "Supervisor", ...JOB_TITLES, user: "A staff member", leaver: "The person leaving", portal_admin: "Portal admin" };

/**
 * A step the portal knows by more than its words. The first three it fills in or ticks itself, and they can't be
 * edited, moved to another part or removed; the other two carry the name of who gets their email.
 */
export const stepMarks = ["portal_access", "receipts", "leftovers", "takeover", "email"] as const;
export type StepMark = (typeof stepMarks)[number];
export const isPortalStep = (mark: StepMark | null) => mark === "portal_access" || mark === "receipts" || mark === "leftovers";

export const STEP_TITLE_MAX = 120;
export const STEP_DETAILS_MAX = 2000;
