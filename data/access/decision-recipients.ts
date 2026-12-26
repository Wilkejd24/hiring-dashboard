// The decision batch screen: who of an ended role still needs a decision message.

import {
  decisionBatchContextTx,
  isEndedRole,
  needsDecisionTx,
  type DecisionBatchContext,
  type DecisionRecipient,
} from "@/data/comms/decisions";
import { roleIdSchema } from "@/data/hiring/roles";
import { assertAccess, withAccess, type Actor } from "./index";

/** E07-REQ-87: Open and On hold roles. */
export const isLiveRole = (status: string) => status === "open" || status === "on_hold";

export type DecisionBatchScreen = DecisionBatchContext & { recipients: DecisionRecipient[] };

/**
 * E05-REQ-34, 35, 39: the role, its active decision templates and every
 * application that still needs a decision message. Null when the role is
 * unknown; "not_ended" (no event) when it isn't Filled or Closed and (for an Open or On hold role) nobody needs a decision message. Event
 * `message.batch_opened` on the role, with the count.
 */
export async function listDecisionRecipients(actor: Actor | null, roleId: string, now: Date = new Date()): Promise<DecisionBatchScreen | "not_ended" | null> {
  await assertAccess(actor, { permission: "message.send", action: "message.batch_opened", record: { type: "role", id: roleId } });
  if (!roleIdSchema.safeParse(roleId).success) return null;
  let notEnded = false;
  const screen = await withAccess<DecisionBatchScreen | null>(
    actor,
    {
      permission: "message.send",
      action: "message.batch_opened",
      record: { type: "role", id: roleId },
      details: (r) => ({ count: r.recipients.length }),
    },
    async (tx, a) => {
      const context = await decisionBatchContextTx(tx, roleId, a.userId);
      if (!context) return null;
      const recipients = await needsDecisionTx(tx, roleId, now);
      // E07-REQ-87: an Open or On hold role opens the batch too, whenever anyone needs a decision message.
      if (!isEndedRole(context.role.status) && !(isLiveRole(context.role.status) && recipients.length > 0)) {
        notEnded = true;
        return null;
      }
      return { ...context, recipients };
    },
  );
  return notEnded ? "not_ended" : screen;
}
