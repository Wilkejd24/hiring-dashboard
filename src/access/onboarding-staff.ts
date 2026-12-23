import { z } from "zod";
import { churchDate } from "@/src/core/church-date";
import { getOnboardingViewTx, type OnboardingView } from "@/src/hiring/onboarding";
import { newHireHeaderTx, newHireRowsTx, openedPageAtTx, type NewHireHeader, type NewHireRow } from "@/src/hiring/onboarding-staff";
import { can } from "@/src/identity/permissions";
import { withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";

/**
 * Story 20.2: the Onboarding module through the data access layer. Both reads need `candidate.view` (hiring managers,
 * admins and interviewers; not Staff) and show only the hires the viewer may see (limited roles). Changes go through
 * `src/access/onboarding.ts`, as they did from the profile.
 */

export type NewHires = { current: NewHireRow[]; finished: NewHireRow[]; late: number; today: string };

/** The New hires list, and the Home tile's counts: one read, so the two always agree. Event `onboarding.list_viewed`. */
export function listNewHires(actor: Actor | null, now: Date = new Date()): Promise<NewHires> {
  return withAccess<NewHires>(actor, { permission: "candidate.view", action: "onboarding.list_viewed", record: { type: "onboarding" } }, async (tx, a) => {
    const scope = await roleScopeTx(tx, a);
    const rows = (await newHireRowsTx(tx, now)).filter((r) => canSee(scope, r.roleId, r.applicationId));
    const current = rows.filter((r) => !r.finished);
    return {
      current,
      // The most recent start first: the ones someone is likeliest to look for.
      finished: rows.filter((r) => r.finished).reverse(),
      late: current.reduce((n, r) => n + r.late.length, 0),
      today: churchDate(now),
    };
  });
}

export type NewHire = NewHireHeader & {
  view: OnboardingView;
  openedPageAt: Date | null;
  /** Here only by an invitation to interview in a limited role: reads it, changes nothing. */
  invitedOnly: boolean;
};

/**
 * One hire's page. Null for an application with no onboarding; a hire in a limited role the viewer may not see is
 * refused by `withAccess`, and the page answers both the same way. Event `onboarding.person_viewed`.
 */
export async function getNewHire(actor: Actor | null, applicationId: string, now: Date = new Date()): Promise<NewHire | null> {
  return withAccess<NewHire | null>(
    actor,
    { permission: "candidate.view", action: "onboarding.person_viewed", record: { type: "application", id: applicationId } },
    async (tx, a) => {
      if (!z.uuid().safeParse(applicationId).success) return null;
      const header = await newHireHeaderTx(tx, applicationId);
      if (!header) return null;
      const invitedOnly = (await roleScopeTx(tx, a)).hiddenRoleIds.has(header.roleId);
      const manage = !invitedOnly && !header.archived && can(a.appRole, "onboarding.manage");
      const view = await getOnboardingViewTx(tx, applicationId, manage, now);
      if (!view) return null;
      return { ...header, view, openedPageAt: await openedPageAtTx(tx, applicationId), invitedOnly };
    },
  );
}
