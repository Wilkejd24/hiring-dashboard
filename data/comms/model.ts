import { CHURCH_TIME_ZONE, churchDate } from "@/data/core/church-date";

/**
 * Comms values shared by the schema, the operations and the pages. Kept free
 * of database imports so client components can use it.
 */

/**
 * E05-REQ-15: update or decision, sent by a person. The system kinds are E04's
 * automatic sends (acknowledgment, the applicant's personal link, a candidate
 * step sent), created at once in migration 0012 so no later enum change is needed.
 */
export const messageKinds = ["update", "decision", "acknowledgment", "applicant_link", "step_sent", "welcome", "welcome_reminder", "interview"] as const;
export type MessageKind = (typeof messageKinds)[number];

/** The kinds only a system send records (`queueSystemMessageTx`). */
export const systemMessageKinds = ["acknowledgment", "applicant_link", "step_sent", "welcome", "welcome_reminder", "interview"] as const;
export type SystemMessageKind = (typeof systemMessageKinds)[number];

/**
 * E05-REQ-24, 41, INV-5: the message kinds that count as contact when Sent.
 * Not `applicant_link`: an applicant asking for their link again is not the
 * church being in touch (the candidate most likely to feel ignored would drop
 * off the no-contact flag). A later epic adding a kind says here whether it counts.
 * Epic 14 (INV-5): `interview` ("Your interview is booked") counts as contact.
 */
export const contactMessageKinds = ["update", "decision", "step_sent", "acknowledgment", "interview"] as const satisfies readonly MessageKind[];

/** The kinds a person picks when sending or keeping a template. */
export const sendableMessageKinds = ["update", "decision"] as const;
export type SendableMessageKind = (typeof sendableMessageKinds)[number];

/** Epic 8 story 8.5: the kinds a template can have: the two a person sends, and the Welcome email (sent by Send welcome only). */
export const templateKinds = [...sendableMessageKinds, "welcome", "welcome_reminder"] as const;
/** The template kinds that are fixed: one starter each, used by the system (Send welcome, the daily reminder), never picked by a person. */
export const fixedTemplateKinds = ["welcome", "welcome_reminder"] as const;
export const isFixedTemplateKind = (kind: string): boolean => (fixedTemplateKinds as readonly string[]).includes(kind);
export type TemplateKind = (typeof templateKinds)[number];


/**
 * E05-REQ-10; story 9.4 (E09-REQ-11, 12) adds `scheduled` (held for the undo window, `send_after` set) and
 * `cancelled` (stopped during the hold, never sent). Only `sent` counts as contact or as telling the candidate (E09-REQ-14).
 */
export const messageStatuses = ["sending", "sent", "failed", "scheduled", "cancelled"] as const;
export type MessageStatus = (typeof messageStatuses)[number];

/** E09-REQ-11: a message a person sends waits this long as Scheduled before it goes to the email service. */
export const MESSAGE_HOLD_MS = 5 * 60 * 1000;

/**
 * Why a Scheduled message was cancelled (`cancel_reason`): the sender or a user with message.send (`sender`), or the
 * release found something changed during the hold: archived, its decision reopened or made again, or the address.
 */
export const messageCancelReasons = ["sender", "archived", "no_decision", "decision_changed", "file_removed", "no_message_chosen", "address_changed"] as const;
export type MessageCancelReason = (typeof messageCancelReasons)[number];

const CANCEL_TEXT: Record<MessageCancelReason, string> = {
  sender: "Cancelled",
  archived: "Cancelled: the candidate was archived",
  no_decision: "Cancelled: the decision was reopened",
  decision_changed: "Cancelled: the decision changed",
  file_removed: "Cancelled: an attached file was removed",
  no_message_chosen: "Cancelled: you chose to send nothing",
  address_changed: "Cancelled: the candidate's email address changed",
};
export function messageCancelText(reason: MessageCancelReason | null): string {
  return CANCEL_TEXT[reason ?? "sender"];
}

/**
 * Epic 16, story 9: why a message set to send later was not sent at its time (`held_reason`). It stays Scheduled and
 * is never sent on its own; a person cancels it, or changes its time once the reason no longer applies.
 */
export const messageHeldReasons = ["archived", "no_decision", "decision_changed", "outcome_changed", "already_told", "address_changed", "file_removed", "no_message_chosen"] as const;
export type MessageHeldReason = (typeof messageHeldReasons)[number];

const HELD_TEXT: Record<MessageHeldReason, string> = {
  archived: "the candidate is archived",
  no_decision: "the decision was reopened",
  decision_changed: "the decision changed",
  outcome_changed: "the candidate's outcome changed after you wrote it",
  already_told: "this candidate was already told",
  address_changed: "the candidate's email address changed",
  file_removed: "an attached file was removed",
  no_message_chosen: "you chose to send nothing",
};
export function messageHeldText(reason: MessageHeldReason): string {
  return `Held, not sent: ${HELD_TEXT[reason]}.`;
}

/**
 * Story 9.5 (E09-REQ-19): what the email service later reported about a Sent message. Stored with `delivery_at`;
 * a bounced message does not count as contact or as telling the candidate (INV-5).
 */
export const messageDeliveries = ["delivered", "bounced", "complained"] as const;
export type MessageDelivery = (typeof messageDeliveries)[number];

/** E09-REQ-20: what the profile says. No vendor name; a bounce says what to do. */
const DELIVERY_LABELS: Record<MessageDelivery, string> = {
  delivered: "Delivered",
  bounced: "Bounced: check the address",
  complained: "Reported as unwanted",
};
export function messageDeliveryLabel(delivery: MessageDelivery): string {
  return DELIVERY_LABELS[delivery];
}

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
  welcome: "Welcome",
  welcome_reminder: "Welcome reminder",
  interview: "Interview",
};
export function messageKindLabel(kind: MessageKind): string {
  return KIND_LABELS[kind];
}

const STATUS_LABELS: Record<MessageStatus, string> = {
  sending: "Sending…",
  sent: "Sent",
  failed: "Failed",
  scheduled: "Scheduled",
  cancelled: "Cancelled",
};
export function messageStatusLabel(status: MessageStatus): string {
  return STATUS_LABELS[status];
}

const FAILURE_TEXT: Record<MessageFailure, string> = {
  refused: "The email service refused this address.",
  unreachable: "The email service didn't answer, so it may or may not have been delivered.",
};
export function messageFailureText(failure: MessageFailure): string {
  return FAILURE_TEXT[failure];
}

/** AD-25: a Sending message untouched this long was cut off and may be tried again. */
export const STALE_SENDING_MS = 10 * 60 * 1000;

/**
 * Story 6.10: a stuck Sending message is retried with its stored idempotency
 * key only while the email service still remembers it. Resend keeps an
 * idempotency key for 24 hours; 23 hours leaves an hour's margin. The window
 * counts from the message's creation (a send-later one: the moment it left),
 * the earliest moment any of its keys was first used, so a chain of same-key
 * retries can never reach past it.
 * shortcut: a key made by a later retry is timed from the first attempt too, so it asks to confirm sooner than it
 * must; store the key's own first use if that gets in the way.
 * From then on the message may already have reached the candidate, and it is
 * sent again only after the sender confirms it didn't.
 */
export const SAFE_RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;

/**
 * What a retry of a message may do now (AD-25, story 6.10): `retry` — a
 * Failed message, or a Sending one untouched for 10 minutes (same key for a
 * stuck send); `confirm` — it may have arrived (Failed as `unreachable`, or
 * stuck Sending) and 23 hours or more have passed since `createdAt`: only a
 * confirmed resend with a new key; `none` — Sent, or Sending for under 10
 * minutes. A `refused` one never needs confirming.
 */
export type RetryRule = "retry" | "confirm" | "none";
export function retryRule(status: MessageStatus, updatedAt: Date, createdAt: Date, now: Date = new Date(), failure: string | null = null): RetryRule {
  if (status === "failed" && failure !== "unreachable") return "retry";
  if (status !== "failed" && status !== "sending") return "none";
  if (status === "sending" && now.getTime() - updatedAt.getTime() < STALE_SENDING_MS) return "none";
  return now.getTime() - createdAt.getTime() >= SAFE_RETRY_WINDOW_MS ? "confirm" : "retry";
}

/** Whether the person's address is still the one a message was written to. A change of capital letters is not a change. */
export const sameAddress = (now: string | null, writtenTo: string) => now?.toLowerCase() === writtenTo.toLowerCase();

export const SUBJECT_MAX_LENGTH = 200;
export const BODY_MAX_LENGTH = 10_000;

/** E05-REQ-28: how a logged contact happened (a call, an email outside the app, in person, other). */
export const contactWays = ["phone", "outside_email", "in_person", "other"] as const;
export type ContactWay = (typeof contactWays)[number];

const WAY_LABELS: Record<ContactWay, string> = {
  phone: "Phone",
  outside_email: "Email outside the app",
  in_person: "In person",
  other: "Other",
};
export function contactWayLabel(way: ContactWay): string {
  return WAY_LABELS[way];
}

export const CONTACT_NOTE_MAX_LENGTH = 1_000;

/** E05-REQ-28: a logged contact is dated within the last year (365 days before today, Chicago). */
export const CONTACT_MAX_AGE_DAYS = 365;

/** D6, E05-REQ-25: an open application is flagged after this many calendar days with no contact. */
export const NO_CONTACT_DAYS = 14;

/** Days are counted in the church's calendar (spine: Dates; E05 story 5.3). Defined in Core, re-exported here. */
export { CHURCH_TIME_ZONE, churchDate };

const dayNumber = (isoDate: string) => {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** A church date (`YYYY-MM-DD`) moved by `days` calendar days. */
export function shiftChurchDate(isoDate: string, days: number): string {
  return new Date((dayNumber(isoDate) + days) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Whole calendar days from `from` (an instant, or a `YYYY-MM-DD` church date)
 * to `now`, in the church's time zone: date(now) − date(from). Never negative.
 */
export function daysSince(from: Date | string, now: Date = new Date()): number {
  const start = typeof from === "string" ? from : churchDate(from);
  return Math.max(0, dayNumber(churchDate(now)) - dayNumber(start));
}

/**
 * E05-REQ-25, INV-5: an application with no outcome, in an Open or On Hold
 * role, whose last contact is 14 or more calendar days ago.
 */
export function isStale(days: number, outcome: string | null, roleStatus: string): boolean {
  return outcome === null && (roleStatus === "open" || roleStatus === "on_hold") && days >= NO_CONTACT_DAYS;
}

/** The outcomes that need a decision message (D9: not Withdrew). */
export const decidedOutcomes = ["declined", "hired"] as const;
export type DecidedOutcome = (typeof decidedOutcomes)[number];

/** Story 5.4: the starter decision template each outcome starts from (by name). */
export const DEFAULT_DECISION_TEMPLATE_NAMES: Readonly<Record<DecidedOutcome, string>> = {
  declined: "Not moving forward",
  hired: "Welcome aboard",
};

/**
 * Story 5.4, E05-REQ-45 (story 5.5): the decision template an outcome starts
 * from: the active one named for it (Declined: "Not moving forward", Hired:
 * "Welcome aboard"). Null when it is retired or renamed: the message then
 * starts with no template and an empty draft, never another outcome's text.
 * `templates` are active ones; those without `kind` are taken as decision templates.
 */
export function defaultDecisionTemplate<T extends { name: string; kind?: string }>(templates: readonly T[], outcome: DecidedOutcome): T | null {
  const wanted = DEFAULT_DECISION_TEMPLATE_NAMES[outcome].toLowerCase();
  return templates.find((t) => (t.kind === undefined || t.kind === "decision") && t.name.toLowerCase() === wanted) ?? null;
}

/** E05-REQ-47: a correction's reason (kept in the history, never in the audit log). */
export const CORRECTION_REASON_MAX_LENGTH = 1_000;

/** Epic 16, story 3: a file that came with a reply. `documentId` when it was kept; otherwise why it wasn't. */
export type ReplyFile = { fileName: string; sizeBytes: number; documentId: string | null; refused?: string };
