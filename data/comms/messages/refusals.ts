// What a refused message action tells the person.

export const SUBJECT_TOO_LONG = "Keep the subject to 200 characters or fewer.";
export const BODY_TOO_LONG = "Keep the message to 10,000 characters or fewer.";
export const SUBJECT_ONE_LINE = "Keep the subject on one line.";

export const TEMPLATE_NOT_FOUND = "This template isn't available. Reload the page and choose another.";
export const NO_EMAIL_MESSAGE = "This candidate has no email address, so the dashboard can't send a message.";
export const ALREADY_SENT_MESSAGE = "This message was already sent.";
export const REDACTED_RETRY_MESSAGE = "This message held a personal link. Send a new one instead.";
export const MESSAGE_NOT_FOUND = "This message isn't available. Reload the page.";
export const STILL_SENDING_MESSAGE = "This message is already sent or still sending. Reload the page.";
/** Story 6.10: a plain retry of a message stuck Sending 23 hours or more. */
export const UNCONFIRMED_RESEND_MESSAGE =
  "This message may have reached the candidate. Check with them, then use Send again and confirm they didn't receive it.";
/** E05-REQ-43: a decision message is not sent again once the candidate was told for the current decision. */
export const ALREADY_TOLD_RETRY_MESSAGE = "This candidate was already told.";
/** E05-REQ-43: nor once the decision changed (reopened, or decided again) since it was recorded. */
export const DECISION_CHANGED_RETRY_MESSAGE = "The decision changed since this message.";
/** E05-REQ-43: nor while the application has no decision (never decided, or reopened). */
export const NO_DECISION_RETRY_MESSAGE = "This application has no decision now. Send a new message instead.";
/** Epic 16: a message is not sent again without the files it carried. */
export const REMOVED_FILE_RETRY_MESSAGE = "A file attached to this message was removed. Send a new message instead.";
/** A message is never sent again to an address the person no longer has. */
export const ADDRESS_CHANGED_RETRY_MESSAGE = "The candidate's email address changed since this message. Write a new message instead.";
/** E09-REQ-12, 13: a Scheduled message that is no longer Scheduled. */
export const CANCELLED_MESSAGE = "This message was cancelled.";
export const WAITING_MESSAGE = "This message is waiting to be sent. Cancel it or use Send now.";
export const SENDING_NOW_MESSAGE = "This message is already on its way.";
/** E09-REQ-13: Send now refused because the application changed during the hold (the message is cancelled). */
export const HELD_CHANGED_MESSAGE = "Not sent: the candidate or the decision changed since this message was written.";

/** Story 6.10: a confirmed resend of a message that doesn't need one (Failed, or stuck under 23 hours). */
export const RESEND_NOT_NEEDED_MESSAGE = "This message doesn't need a confirmed resend. Reload the page.";

export const NOT_SEND_LATER_MESSAGE = "This message has no send time to change. Cancel it or use Send now.";
