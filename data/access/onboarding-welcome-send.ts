// Emails the new hire their private welcome link.

import { fail, ok, type ActionResult } from "@/data/core/result";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { markWelcomeSentTx, welcomeSendContextTx } from "@/data/hiring/onboarding-welcome";
import { activeWelcomeTemplateTx, ensureWelcomeTemplateTx } from "@/data/comms/templates";
import { fillInValues, fillTemplate, unfilledFillIns } from "@/data/comms/fill-ins";
import { HiringInputError } from "@/data/hiring/errors";
import { applicantLinkAlive } from "@/data/hiring/model";
import { formatLongDay } from "@/data/hiring/start-date";
import { canEmailLinks, emailLinkTx, sendAfterResponse, type LinkEmail } from "./applicant";
import { SystemMessageInputError, type QueuedSystemMessage } from "./messages";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { ONBOARDING_NOT_FOUND } from "./onboarding";

export const NO_EMAIL_FOR_WELCOME = "This person has no email address, so the welcome can't be sent. Add one first.";
export const EMAIL_NOT_CONFIGURED = "The dashboard can't email links right now. Try again later.";
/** Sending the welcome again is refused for this long after a send, so a double click sends one email. */
export const WELCOME_RESEND_SECONDS = 30;
export const WELCOME_JUST_SENT = "The welcome was just sent. Wait a moment before sending it again.";
export const WELCOME_TEMPLATE_MISSING = "There is no active Welcome template. Add or restore one in Settings → Templates.";

/**
 * E08-REQ-34, 35, 58: emails the new hire their private welcome link from the active Welcome template (recorded
 * as a `welcome` message, the link kept out of the stored copy; a fresh link each time, so a re-send replaces the
 * old one once it is opened). Needs an email address and a template whose fill-ins can all be filled. The email
 * goes out after the response. Event `onboarding.welcome.sent` (`applicationId`, `messageId`), beside
 * `message.created` and `applicant_link.issued`.
 */
export async function sendWelcome(actor: Actor | null, applicationId: string): Promise<ActionResult<{ messageId: string }>> {
  const action = "onboarding.welcome.sent";
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ messageId: string }>(actor, "onboarding.manage", action, record);
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", ONBOARDING_NOT_FOUND);
  if (!canEmailLinks()) return fail("email_unavailable", EMAIL_NOT_CONFIGURED);
  let queued: QueuedSystemMessage | null = null;
  try {
    const done = await withAccess<{ messageId: string } | null>(
      actor,
      { permission: "onboarding.manage", action, record, details: (r) => ({ applicationId, messageId: r.messageId }) },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const context = await welcomeSendContextTx(tx, applicationId, a.userId);
        if (!context) return null;
        // A second send at the same moment (a double click, two tabs) waits on the row lock and is refused here.
        if (context.welcomeSentAt && Date.now() - context.welcomeSentAt.getTime() < WELCOME_RESEND_SECONDS * 1000) {
          throw new HiringInputError("welcome_just_sent", WELCOME_JUST_SENT);
        }
        await ensureWelcomeTemplateTx(tx);
        const template = await activeWelcomeTemplateTx(tx);
        if (!template) throw new HiringInputError("welcome_template_missing", WELCOME_TEMPLATE_MISSING);
        if (!applicantLinkAlive({ outcome: "hired", decidedAt: null, onboarding: { startDate: context.startDate, status: "active" } })) {
          throw new HiringInputError("link_expired", "The start date was more than 30 days ago, so a welcome link would not work. Change the start date first.");
        }
        if (!template.body.includes("{welcome link}")) {
          throw new HiringInputError("template_no_link", "The Welcome template has no {welcome link}, so the new hire couldn't open their page. Add it in Settings → Templates.");
        }
        const base = { personName: context.personName, roleTitle: context.roleTitle, senderName: context.senderName, startDate: formatLongDay(context.startDate) };
        const subject = fillTemplate(template.subject, fillInValues(base));
        const stillOpen = unfilledFillIns(subject);
        const email: LinkEmail = {
          kind: "welcome",
          subject,
          body: (url) => {
            const body = fillTemplate(template.body, fillInValues({ ...base, welcomeLink: url }));
            stillOpen.push(...unfilledFillIns(body));
            return body;
          },
          actor: "system",
        };
        const sent = await emailLinkTx(tx, { applicationId, roleTitle: context.roleTitle }, "welcome", email);
        if (!sent) throw new HiringInputError("no_email", NO_EMAIL_FOR_WELCOME);
        if (stillOpen.length > 0) {
          throw new HiringInputError("template_unfilled", `The Welcome template has text in braces that can't be filled in: ${[...new Set(stillOpen)].join(", ")}. Fix it in Settings → Templates.`);
        }
        await markWelcomeSentTx(tx, context.onboardingId);
        queued = sent.queued;
        return { messageId: sent.queued.messageId };
      },
    );
    if (!done) return fail("not_found", ONBOARDING_NOT_FOUND);
    sendAfterResponse([queued]);
    return ok(done);
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The welcome email is too long or has line breaks in its subject. Shorten the Welcome template in Settings → Templates.");
    return hiringResult(error);
  }
}
