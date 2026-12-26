/** The shapes the decision message screen passes around, and who can be ticked. */
import type { DecidedOutcome } from "@/data/comms/model";
export type Recipient = { applicationId: string; personName: string; hasEmail: boolean; outcome: DecidedOutcome; unconfirmed: boolean };
export type Template = { id: string; name: string; subject: string; body: string };
export type Fields = { subject?: string; body?: string; templateId?: string; recipients?: string };

// E05-REQ-44: a previous decision message that was never confirmed may have arrived: it can't be ticked here.
export const sendable = (r: Recipient) => r.hasEmail && !r.unconfirmed;
