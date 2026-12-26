// Withdraws the interview times offered to a candidate.

import { eq } from "drizzle-orm";
import { withAccess, type Actor } from "./index";
import { sendAfterResponse } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { withdrawnInterviewEmail } from "@/data/comms/interview-emails/to-candidate";
import { queueSystemMessageTx, SystemMessageInputError } from "@/data/comms/messages/system-send";
import { HiringInputError } from "@/data/hiring/errors";
import { INTERVIEW_NOTE_MAX } from "@/data/hiring/interview-input";
import { interviewContextTx } from "@/data/hiring/interviews";
import { lockInterviewTx } from "@/data/hiring/interview-offers";
import { interview } from "@/data/hiring/schema";
import { automaticTemplateTx } from "@/data/comms/automatic-templates";
import { UUID, OFFER_GONE } from "./interview-offers";
import { firstNameOf } from "@/data/core/first-name";

export type OfferCancelled = { interviewId: string; applicationId: string };

/** E14-REQ-46: withdraws an Offered interview. Emails only the candidate "Your interview times are withdrawn" with the note. No `.ics`, no Google call. */
export async function cancelOffer(actor: Actor | null, interviewId: string, rawNote: unknown): Promise<ActionResult<OfferCancelled>> {
  if (!UUID.test(interviewId)) return fail("not_found", "This interview isn't available.");
  const refused = await permissionFirst<OfferCancelled>(actor, "message.send", "interview.offer_cancelled", { type: "interview", id: interviewId });
  if (refused) return refused;
  const note = typeof rawNote === "string" ? rawNote.trim() : "";
  if ([...note].length > INTERVIEW_NOTE_MAX) return fail("invalid_input", "Check the highlighted fields.", { note: `Use ${INTERVIEW_NOTE_MAX.toLocaleString("en-US")} characters or fewer.` });
  try {
    const result = await withAccess<(OfferCancelled & { queued: Awaited<ReturnType<typeof queueSystemMessageTx>> }) | null>(
      actor,
      {
        permission: "message.send",
        action: "interview.offer_cancelled",
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, hasNote: note.length > 0 }),
      },
      async (tx, a) => {
        const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
        if (!found) return null;
        const locked = await lockInterviewTx(tx, found.applicationId, interviewId);
        if (!locked || (locked.status !== "offered" && locked.status !== "requested")) throw new HiringInputError("not_offered", OFFER_GONE);
        const context = await interviewContextTx(tx, found.applicationId);
        if (!context) return null;
        const at = new Date();
        await tx.update(interview).set({ status: "cancelled", cancelledAt: at, cancelledBy: a.userId, cancelNote: note || null, updatedAt: at }).where(eq(interview.id, interviewId));
        const mail = withdrawnInterviewEmail({ firstName: firstNameOf(context.personName), roleTitle: context.roleTitle, note: note || null }, await automaticTemplateTx(tx, "interview_offer_withdrawn"));
        const queued = await queueSystemMessageTx(tx, { kind: "system", job: "comms" }, { applicationId: found.applicationId, kind: "interview", subject: mail.subject, body: mail.body, replyTo: a.email });
        return { interviewId, applicationId: found.applicationId, queued };
      },
    );
    if (!result) return fail("not_found", "This interview isn't available.");
    sendAfterResponse([result.queued]);
    return ok({ interviewId: result.interviewId, applicationId: result.applicationId });
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long. Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}
