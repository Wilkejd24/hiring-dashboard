/**
 * Story 26.9: which steps fit which hire, for the server and the Start dialog, so that the number the dialog says is
 * the number made. The answers hold nothing about pay, tax or insurance. No library imports: browsers load this.
 */

export const fitFlags = ["employee", "contractor", "full_time", "pastor", "keys", "computer", "charge_card", "office", "amazon"] as const;
export type Fit = (typeof fitFlags)[number];

export const needs = ["keys", "computer", "charge_card", "office", "amazon"] as const;
export type Need = (typeof needs)[number];

/** As the template editor offers them, after "Only for". */
export const FIT_LABELS: Record<Fit, string> = {
  employee: "Employees",
  contractor: "Contractors",
  full_time: "Full time",
  pastor: "Pastors",
  keys: "A job that needs keys",
  computer: "A job that needs a computer",
  charge_card: "A job that needs a charge card",
  office: "Someone with an office",
  amazon: "A job that needs Amazon",
};

export const NEED_LABELS: Record<Need, string> = { keys: "Keys and fob", computer: "Computer or iPad", charge_card: "Charge card", office: "An office", amazon: "Amazon account" };

export type FitAnswers = { employment: "employee" | "contractor"; fullTime: boolean; pastor: boolean; needs: Need[] };

export const DEFAULT_ANSWERS: FitAnswers = { employment: "employee", fullTime: true, pastor: false, needs: ["keys", "computer"] };

function flagsOf(a: FitAnswers): Set<Fit> {
  return new Set<Fit>([a.employment, ...(a.fullTime ? (["full_time"] as const) : []), ...(a.pastor ? (["pastor"] as const) : []), ...a.needs]);
}

/** "employee, full time", for the head of a hire's page. */
export function answersWords(a: FitAnswers): string {
  return [a.employment, a.fullTime ? "full time" : "part time", ...(a.pastor ? ["pastor"] : [])].join(", ");
}

export const BACKGROUND_CHECK_TITLE = "Background check";
/** A staff-owned template task with a title like this counts as the background check, so a second one is not added. */
const BACKGROUND_CHECK = /\bbackground[\s-]*check/i;
/** The new hire's own task never counts: someone on staff must be asked to confirm the check cleared. */
export const isStaffCheck = (t: { title: string; assigneeKind: string }) => t.assigneeKind !== "new_hire" && BACKGROUND_CHECK.test(t.title);

export type FitTask = { title: string; assigneeKind: string; onlyIfMinors: boolean; onlyFor: readonly Fit[] };

/**
 * The steps a hire gets: every "only for" must be true, with the role's minors rule beside them. `addCheck` says a
 * background check is added on top, for a role that works with minors whose template has none for staff.
 */
export function planSteps<T extends FitTask>(tasks: readonly T[], answers: FitAnswers | null, worksWithMinors: boolean): { kept: T[]; leftOut: T[]; addCheck: boolean } {
  const flags = answers ? flagsOf(answers) : new Set<Fit>();
  const fit = (t: T) => (!t.onlyIfMinors || worksWithMinors) && t.onlyFor.every((f) => flags.has(f));
  const kept = tasks.filter(fit);
  return { kept, leftOut: tasks.filter((t) => !fit(t)), addCheck: worksWithMinors && !kept.some(isStaffCheck) };
}
