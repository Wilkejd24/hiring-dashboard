// Copies a candidate's personal scheduling link for staff to send themselves.

import { eq } from "drizzle-orm";
import { withAccess, type Actor } from "./index";
import { applicantLinkUrl, canEmailLinks } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { EMAIL_NOT_CONFIGURED } from "./steps";
import { recordAuditEvent } from "@/data/core/audit";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { HiringInputError } from "@/data/hiring/errors";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { interview } from "@/data/hiring/schema";
import { UUID, OFFER_GONE } from "./interview-offers";

/**
 * "Copy scheduling link": the candidate's personal `/my` link for staff to paste into a text or an
 * email. It is a new personal link of the existing kind (the older ones keep working), returned
 * once to the signed-in staff member and never stored or logged in the clear (only its hash is
 * stored). Audit `interview.link_copied` and `applicant_link.issued` with ids only.
 */
export async function copySchedulingLink(actor: Actor | null, interviewId: string): Promise<ActionResult<{ url: string }>> {
  if (!UUID.test(interviewId)) return fail("not_found", "This interview isn't available.");
  const refused = await permissionFirst<{ url: string }>(actor, "message.send", "interview.link_copied", { type: "interview", id: interviewId });
  if (refused) return refused;
  if (!canEmailLinks()) return fail("email_unavailable", EMAIL_NOT_CONFIGURED);
  try {
    const link = await withAccess<{ url: string; applicationId: string } | null>(
      actor,
      { permission: "message.send", action: "interview.link_copied", record: { type: "interview", id: interviewId }, details: (r) => ({ applicationId: r.applicationId }) },
      async (tx, a) => {
        const [found] = await tx.select({ applicationId: interview.applicationId, status: interview.status }).from(interview).where(eq(interview.id, interviewId));
        if (!found) return null;
        if (found.status !== "offered" && found.status !== "requested") throw new HiringInputError("not_offered", OFFER_GONE);
        await assertNotArchivedTx(tx, found.applicationId);
        const issued = await issueLinkTx(tx, found.applicationId);
        if (!issued) return null;
        await recordAuditEvent(tx, {
          actorUserId: a.userId,
          action: "applicant_link.issued",
          outcome: "allowed",
          recordType: "application",
          recordId: found.applicationId,
          details: { applicationId: found.applicationId, linkId: issued.linkId, reason: "interview_copy", messageId: null, actor: "user" },
        });
        return { url: applicantLinkUrl(issued.token), applicationId: found.applicationId };
      },
    );
    if (!link) return fail("not_found", "This interview isn't available.");
    return ok({ url: link.url });
  } catch (error) {
    return hiringResult(error);
  }
}
