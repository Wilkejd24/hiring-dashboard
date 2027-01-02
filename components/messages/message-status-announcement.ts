// The words the saved notice uses after a message is sent, retried or sent again.

import type { MessageStatus } from "@/data/comms/model";

/** What the saved message says after a send or a retry. */
export const STATUS_ANNOUNCEMENT: Record<MessageStatus, string> = {
  sent: "Message sent",
  failed: "Message failed to send",
  sending: "Message recorded; sending not confirmed yet",
  scheduled: "Message scheduled: it goes in 5 minutes unless you cancel it",
  cancelled: "Message cancelled",
};

/** One the service never answered for may have arrived, so it is worded as unconfirmed, not failed. */
export const shownStatus = (sent: { status: MessageStatus; unsure?: boolean }): MessageStatus => (sent.unsure ? "sending" : sent.status);
