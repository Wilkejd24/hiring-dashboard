/** Stories 26.4 and 26.8: who may see an offboarding, and whose each step is. Nothing here reads or writes. */

import { isJob, JOB_TITLES, type StepWho } from "./step-kinds";

export type Viewer = { userId: string; /** A Portal admin. */ admin: boolean };

/**
 * Portal admins, and whoever runs it, for that person only. Never the person leaving, an admin included.
 * Everything that reads or changes an offboarding asks this.
 */
export const mayRun = (viewer: Viewer, run: { personId: string; runnerId: string }) => run.personId !== viewer.userId && (viewer.admin || run.runnerId === viewer.userId);

/**
 * Whose a step is. The supervisor's, the portal's and the leaver's own (whoever runs it ticks for them) are the
 * runner's. So is a job nobody holds, and a step of someone whose access is off or who is the one leaving.
 */
export function assigneeOf(step: { who: StepWho; whoUserId: string | null }, run: { personId: string; runnerId: string }, active: ReadonlySet<string>): string {
  const named = step.who === "user" || isJob(step.who) ? step.whoUserId : null;
  return named && named !== run.personId && active.has(named) ? named : run.runnerId;
}

/** The job a person has a step through, for "Who can see this". */
export const jobWords = (whos: readonly StepWho[]) => [...new Set(whos.filter(isJob).map((w) => JOB_TITLES[w]))].join(", ");
