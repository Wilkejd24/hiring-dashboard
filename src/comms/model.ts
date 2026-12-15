/**
 * Comms values shared by the schema, the operations and the pages. Kept free
 * of database imports so client components can use it.
 */

/**
 * E05-REQ-15: update or decision, sent by a person. The system kinds are E04's
 * automatic sends (acknowledgment, the applicant's personal link, a candidate
 * step sent), created at once in migration 0011 so no later enum change is needed.
 */
export const messageKinds = ["update", "decision", "acknowledgment", "applicant_link", "step_sent"] as const;
export type MessageKind = (typeof messageKinds)[number];

/** The kinds only a system send records (`queueSystemMessageTx`). */
export const systemMessageKinds = ["acknowledgment", "applicant_link", "step_sent"] as const;
export type SystemMessageKind = (typeof systemMessageKinds)[number];

/** The kinds a person picks when sending or keeping a template. */
export const sendableMessageKinds = ["update", "decision"] as const;
export type SendableMessageKind = (typeof sendableMessageKinds)[number];

/** E05-REQ-10. */
export const messageStatuses = ["sending", "sent", "failed"] as const;
export type MessageStatus = (typeof messageStatuses)[number];

/**
 * Why a send failed (AD-25): `refused` when the email service answered with
 * an error, `unreachable` when the call itself failed. Only this code is
 * stored and logged: the service's own text can hold the address.
 */
export const messageFailures = ["refused", "unreachable"] as const;
export type MessageFailure = (typeof messageFailures)[number];

const KIND_LABELS: Record<MessageKind, string> = {
  update: "Update",
  decision: "Decision",
  acknowledgment: "Acknowledgment",
  applicant_link: "Application link",
  step_sent: "Step",
};
export function messageKindLabel(kind: MessageKind): string {
  return KIND_LABELS[kind];
}

const STATUS_LABELS: Record<MessageStatus, string> = { sending: "Sending…", sent: "Sent", failed: "Failed" };
export function messageStatusLabel(status: MessageStatus): string {
  return STATUS_LABELS[status];
}

const FAILURE_TEXT: Record<MessageFailure, string> = {
  refused: "The email service refused this address.",
  unreachable: "The email service didn't answer.",
};
export function messageFailureText(failure: MessageFailure): string {
  return FAILURE_TEXT[failure];
}

/** AD-25: a Sending message untouched this long was cut off and may be tried again. */
export const STALE_SENDING_MS = 10 * 60 * 1000;

export const SUBJECT_MAX_LENGTH = 200;
export const BODY_MAX_LENGTH = 10_000;
