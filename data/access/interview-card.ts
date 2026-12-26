// Reads the Interviews card of a candidate's profile.

import { can } from "@/data/identity/permissions";
import { withAccess, type Actor } from "./index";
import { activeStaffTx } from "@/data/hiring/interview-staff";
import { interviewContextTx } from "@/data/hiring/interviews";
import { listInterviewsTx, type InterviewItem } from "@/data/hiring/interview-list";
import { calendarConnection } from "@/data/hiring/schema";
import { offeredInterviewsTx } from "@/data/hiring/interview-offers";
import { answersTx, requiredInterviewersTx } from "@/data/hiring/interview-answers";
import { calendarStateTx } from "./interview-calendar-state";

// ---------------------------------------------------------------------------
// The Interviews card (E14-REQ-18)

export type InterviewsView = {
  /** Story 15.3: who a scheduler may put in an interviewer's place. */
  replaceWith?: { id: string; name: string }[];
  items: InterviewItem[];
  /** No calendar connection row at all: a Google-made interview then says its changes won't reach Google. */
  calendarDisconnected: boolean;
  /** Story 14.3 (E14-REQ-20, 22, 24): who may change or cancel, and what the card needs to say. */
  /** The application these belong to (the row actions need it). */
  applicationId?: string;
  canManage?: boolean;
  reconnectNeeded?: boolean;
  /** The application has an outcome (recorded, not reopened). */
  hasOutcome?: boolean;
};

/** E14-REQ-18: the application's interviews. Needs `candidate.view`; event `interview.listed` with the count. */
export async function listInterviews(actor: Actor | null, applicationId: string, now: Date = new Date()): Promise<InterviewsView> {
  const view = await withAccess<InterviewsView>(
    actor,
    { permission: "candidate.view", action: "interview.listed", record: { type: "application", id: applicationId }, details: (v) => ({ count: v.items.length }) },
    async (tx, a) => {
      const none = { canManage: false, reconnectNeeded: false, hasOutcome: false };
      const items = await listInterviewsTx(tx, applicationId, now);
      if (items.length === 0) return { items, applicationId, calendarDisconnected: false, ...none };
      const [row] = await tx.select({ id: calendarConnection.id, status: calendarConnection.status }).from(calendarConnection).limit(1);
      const context = await interviewContextTx(tx, applicationId);
      // E15-REQ-21: who has and hasn't answered each pending request with two or more on it.
      const canManage = can(a, "message.send");
      let replaceWith: { id: string; name: string }[] = [];
      if (items.some((i) => i.offer?.requested)) {
        const calendar = await calendarStateTx(tx);
        for (const item of items) {
          const requested = item.offer?.requested;
          if (!requested) continue;
          const [offer] = await offeredInterviewsTx(tx, applicationId, item.id);
          if (!offer) continue;
          const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
          const required = await requiredInterviewersTx(tx, offer, ownerId);
          if (required.length < 2) continue;
          const answers = await answersTx(tx, item.id, requested.at);
          requested.group = required.map((s) => ({ userId: s.id, name: s.name, answer: answers.get(s.id) ?? null, isMe: s.id === a.userId, replaceable: canManage && s.id !== ownerId && offer.interviewerIds.includes(s.id) }));
          if (canManage) replaceWith = (await activeStaffTx(tx)).filter((s) => s.id !== ownerId && !offer.interviewerIds.includes(s.id)).map((s) => ({ id: s.id, name: s.name }));
        }
      }
      return {
        replaceWith,
        items,
        applicationId,
        calendarDisconnected: !row,
        canManage,
        reconnectNeeded: row?.status === "reconnect_needed",
        hasOutcome: Boolean(context?.outcome),
      };
    },
  );
  return view;
}
