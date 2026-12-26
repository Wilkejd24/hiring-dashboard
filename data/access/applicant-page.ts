// Reads the applicant's own page.

import { applicantViewTx, type ApplicantView, type LinkRefusal } from "@/data/hiring/applicant-links";
import { applicantStepsTx, type ApplicantStep } from "@/data/hiring/step-views";
import { welcomeViewTx, type WelcomeView } from "@/data/hiring/hire-page";
import { type ApplicantInterview, applicantInterviewsTx } from "./applicant-calendar";
import { type Context, withApplicantAccess, recordCappedRefusal } from "./applicant-gate";

/** The applicant's page: their application's view, its id (the link's own, for the device's draft keys), its steps (story 4.3) and its interviews (story 14.4). */
export type ApplicantPageView = ApplicantView & { applicationId: string; steps: ApplicantStep[]; welcome: WelcomeView | null; interviews: ApplicantInterview[] };

export type ApplicantPage = { state: "ok"; view: ApplicantPageView } | { state: "none" } | { state: "refused"; rule: LinkRefusal };

/**
 * E04-REQ-17, 20: the applicant's own page from the cookie's token. No token:
 * `none` (nothing recorded). A refused token: `refused` (recorded). Otherwise
 * that one application's view, recorded as `applicant_page.viewed`.
 */
export async function getApplicantPage(token: string | null | undefined, context: Context): Promise<ApplicantPage> {
  if (!token) return { state: "none" };
  const result = await withApplicantAccess<ApplicantPageView | null>(
    token,
    {
      action: "applicant_page.viewed",
      details: (v) => ({ documentCount: v.documents.length, closed: v.closed, stepCount: v.steps.length, welcome: v.welcome !== null, interviewCount: v.interviews.length }),
      oncePerHourPerLink: true,
    },
    async (tx, actor) => {
      const view = await applicantViewTx(tx, actor.applicationId);
      return view
        ? {
            ...view,
            applicationId: actor.applicationId,
            steps: await applicantStepsTx(tx, actor.applicationId),
            welcome: await welcomeViewTx(tx, actor.applicationId, { now: context.now }),
            interviews: await applicantInterviewsTx(tx, actor.applicationId, context.now ?? new Date()),
          }
        : null;
    },
    context,
  );
  if (!result.ok) return { state: "refused", rule: result.denied ? "unknown" : result.rule };
  if (!result.value) {
    await recordCappedRefusal(
      context.ip,
      {
        action: "applicant_link.refused",
        recordType: "application",
        recordId: result.actor.applicationId,
        details: { rule: "unknown", applicationId: result.actor.applicationId, linkId: result.actor.linkId, actor: "applicant" },
      },
      context.now ?? new Date(),
    );
    return { state: "refused", rule: "unknown" };
  }
  return { state: "ok", view: result.value };
}
