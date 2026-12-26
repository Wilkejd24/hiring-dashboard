// Swaps one interviewer of a pending request for another.

import { and, eq } from "drizzle-orm";
import { withAccess, type Actor } from "./index";
import { sendAsks, type Ask } from "./interview-asks";
import { REQUEST_GONE } from "./interview-confirm";
import { calendarStateTx } from "./interviews";
import { hiringResult, permissionFirst } from "./roles";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { HiringInputError } from "@/data/hiring/errors";
import { requiredInterviewersTx } from "@/data/hiring/interview-answers";
import { lockInterviewTx, offeredInterviewsTx } from "@/data/hiring/interview-offers";
import { interviewContextTx } from "@/data/hiring/interviews";
import { lockInterviewersTx, staffByIdsTx } from "@/data/hiring/interview-staff";
import { interview, interviewInterviewer } from "@/data/hiring/schema";
import { runAfterResponse } from "@/data/http/after-response";
import { UUID, UNAVAILABLE } from "./interview-answers";

const REPLACE_ACTION = "interview.interviewer_replaced";

/** E15-REQ-23: swaps one interviewer of a pending request for another, who is then asked. The calendar's owner stays. */
export async function replaceInterviewer(actor: Actor | null, interviewId: string, outUserId: string, inUserId: string): Promise<ActionResult<{ applicationId: string }>> {
  if (!UUID.test(interviewId) || !UUID.test(outUserId) || !UUID.test(inUserId)) return fail("not_found", UNAVAILABLE);
  const refused = await permissionFirst<{ applicationId: string }>(actor, "message.send", REPLACE_ACTION, { type: "interview", id: interviewId });
  if (refused) return refused;
  try {
    const done = await withAccess<{ applicationId: string; ask: Ask | null } | null>(
      actor,
      {
        permission: "message.send",
        action: REPLACE_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, fromUserId: outUserId, toUserId: inUserId }),
      },
      async (tx) => {
        const [found] = await tx.select({ applicationId: interview.applicationId }).from(interview).where(eq(interview.id, interviewId));
        if (!found) return null;
        const row = await lockInterviewTx(tx, found.applicationId, interviewId);
        if (!row || row.status !== "requested" || !row.requestedStartsAt || !row.requestedAt) throw new HiringInputError("not_requested", REQUEST_GONE);
        const [offer] = await offeredInterviewsTx(tx, found.applicationId, interviewId);
        const context = await interviewContextTx(tx, found.applicationId);
        if (!offer || !context) throw new HiringInputError("not_requested", REQUEST_GONE);
        const calendar = await calendarStateTx(tx);
        const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
        if (outUserId === ownerId) throw new HiringInputError("invalid_input", "The interview is booked on their calendar, so they can't be replaced.");
        if (!offer.interviewerIds.includes(outUserId)) throw new HiringInputError("not_requested", REQUEST_GONE);
        const [next] = await staffByIdsTx(tx, [inUserId], { activeOnly: true });
        if (!next || offer.interviewerIds.includes(inUserId) || inUserId === ownerId) throw new HiringInputError("invalid_input", "Choose someone who isn't already on the interview.");
        await lockInterviewersTx(tx, [...offer.interviewerIds, inUserId]);
        await tx.delete(interviewInterviewer).where(and(eq(interviewInterviewer.interviewId, interviewId), eq(interviewInterviewer.userId, outUserId)));
        await tx.insert(interviewInterviewer).values({ interviewId, userId: inUserId, createdAt: new Date() });
        const required = await requiredInterviewersTx(tx, { ...offer, interviewerIds: [...offer.interviewerIds.filter((id) => id !== outUserId), inUserId] }, ownerId);
        const ask: Ask = {
          interviewId,
          applicationId: found.applicationId,
          roleId: context.roleId,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          typeName: row.typeName,
          title: offer.title,
          lengthMinutes: offer.lengthMinutes,
          startsAt: row.requestedStartsAt,
          backupStartsAt: row.backupStartsAt,
          requestedAt: row.requestedAt,
          recipients: [next],
          group: required.length >= 2,
          backupRound: row.firstDeclinedAt !== null,
          inform: null,
        };
        return { applicationId: found.applicationId, ask };
      },
    );
    if (!done) return fail("not_found", UNAVAILABLE);
    const ask = done.ask;
    if (ask) runAfterResponse(() => sendAsks(ask));
    return ok({ applicationId: done.applicationId });
  } catch (error) {
    return hiringResult(error);
  }
}
