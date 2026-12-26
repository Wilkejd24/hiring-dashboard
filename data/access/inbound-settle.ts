// What the inbound mail webhook answers, and the record of an email that goes no further.

import { recordInboundTx } from "@/data/comms/inbound";
import { type ReceivedEvent } from "@/data/comms/inbound-parse";
import { getDb } from "@/data/platform/db";
import { COMMS_ACTOR, recordSystemEvent } from "./index";

export type InboundAnswer = { status: 200 | 503; recorded: boolean };

export const ok = (recorded = false): InboundAnswer => ({ status: 200, recorded });
export const later: InboundAnswer = { status: 503, recorded: false };

export async function settle(event: ReceivedEvent, outcome: "dropped" | "not_forwarded", now: Date): Promise<InboundAnswer> {
  await getDb().transaction(async (tx) => {
    await recordInboundTx(tx, event.emailId, outcome, now);
    await recordSystemEvent(tx, COMMS_ACTOR, { action: `inbound_email.${outcome}`, record: { type: "inbound_email", id: null } });
  });
  return ok();
}
