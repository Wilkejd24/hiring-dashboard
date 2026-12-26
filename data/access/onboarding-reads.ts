// Reads of one hire's onboarding: the Hired dialog, the start date, the section and the page preview.

import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import {
  getOnboardingTx,
  hirePrepTx,
  type HirePrep,
  type OnboardingSummary,
} from "@/data/hiring/hire-start-date";
import { getOnboardingViewTx, type OnboardingView } from "@/data/hiring/onboarding-view";
import { previewContextTx, welcomeViewTx, type WelcomeView } from "@/data/hiring/hire-page";
import { hireTasksTx, type HireTaskView } from "@/data/hiring/new-hire-task-views";
import { can } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { permissionFirst } from "./roles";

/**
 * E08-REQ-03, 04, 06: what the Hired dialog needs: the minors check, an earlier hire of the same person, the role's
 * status and how many applications a close-out would decline. A read for a user who may move applications; it
 * records no event of its own (the profile's `application.viewed` covers the view).
 */
export async function getHirePrep(actor: Actor | null, applicationId: string): Promise<ActionResult<HirePrep & { opensOnboarding: boolean }>> {
  const refused = await permissionFirst<HirePrep & { opensOnboarding: boolean }>(actor, "application.move", "application.viewed", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const prep = await getDb().transaction(async (tx) => {
    const found = await hirePrepTx(tx, applicationId);
    // Epic 16 story 2: an earlier hire in a role the user can't see is not mentioned.
    if (found?.priorHire && actor?.kind === "user" && !canSee(await roleScopeTx(tx, actor), found.priorHire.roleId)) return { ...found, priorHire: null };
    return found;
  });
  // Story 19.22: whether the person can go on to the hire's onboarding.
  return prep ? ok({ ...prep, opensOnboarding: actor?.kind === "user" && can(actor, "onboarding.view") }) : fail("not_found", APPLICATION_NOT_FOUND);
}

/**
 * E08-REQ-08: the start date the profile header shows. Needs `candidate.view`; no event of its own (the profile's
 * `application.viewed` covers the view). Null when the application has no onboarding.
 */
export async function getOnboardingSummary(actor: Actor | null, applicationId: string): Promise<OnboardingSummary | null> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => getOnboardingTx(tx, applicationId));
}

/**
 * E08-REQ-28, 31: the Onboarding section. `candidate.view` (interviewers too, read-only); managers also get the
 * templates and staff the dialogs need. No event of its own: the profile's `application.viewed` covers the view.
 */
export async function getOnboarding(actor: Actor | null, applicationId: string): Promise<OnboardingView | null> {
  const a = await assertAccess(actor, { permission: "onboarding.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  const manage = a.kind === "user" && can(a, "onboarding.manage");
  return getDb().transaction((tx) => getOnboardingViewTx(tx, applicationId, manage));
}

export type HirePagePreview = { roleId: string; welcome: WelcomeView; tasks: HireTaskView[]; sent: boolean };

/**
 * Story 20.1, "See their page": the new hire's page as they will see it, before or after the welcome is sent. Needs
 * `onboarding.manage` on an application the user may see (limited roles). It reads the same view the hire's link
 * opens, without that link: nothing is issued, ended or marked opened, and no task or detail can be written here.
 * No event of its own, like `getOnboarding`. Null when there is no page to show.
 */
export async function getHirePagePreview(actor: Actor | null, applicationId: string): Promise<HirePagePreview | null> {
  await assertAccess(actor, { permission: "onboarding.manage", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  return getDb().transaction(async (tx) => {
    const welcome = await welcomeViewTx(tx, applicationId, { beforeSent: true });
    const context = welcome ? await previewContextTx(tx, applicationId) : null;
    return welcome && context ? { ...context, welcome, tasks: await hireTasksTx(tx, applicationId) } : null;
  });
}
