import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { utc } from "@/data/core/column-types";
import { document, user } from "@/data/core/schema";
import { application, companyFile } from "@/data/hiring/schema";
import { contactWays, messageKinds, messageStatuses, type ReplyFile } from "./model";

// The Comms module's tables (E05 arch-epic, AD-24). IDs are UUID v7 generated
// in the app; times are stored in UTC. `message` is applicant data that E06
// purges with its application; `message_template` is church content.

export const messageKind = pgEnum("message_kind", messageKinds);
export const messageStatus = pgEnum("message_status", messageStatuses);
export const contactWay = pgEnum("contact_way", contactWays);

/**
 * A message template (E05-REQ-16; editing in story 5.2). Names are unique
 * whatever their case. Only update or decision: E04's system kinds use none.
 * Seeds (migration 0012_messages) have no creator.
 */
export const messageTemplate = pgTable(
  "message_template",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    kind: messageKind("kind").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    retiredAt: utc("retired_at"),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("message_template_name_lower_idx").on(sql`lower(${t.name})`),
    check("message_template_kind_sendable", sql`${t.kind} in ('update', 'decision', 'welcome', 'welcome_reminder')`),
  ],
);

/**
 * The church's own wording of one automatic email to candidates (acknowledgment, interview emails, links). A row exists
 * only for an email someone edited; no row means the built-in default text. `key` is one of `AUTO_EMAIL_KEYS`
 * (`./automatic-emails`), checked in code so a new email needs no migration. Church content, not applicant data.
 */
export const automaticEmailTemplate = pgTable(
  "automatic_email_template",
  {
    key: text("key").primaryKey(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    updatedBy: uuid("updated_by").references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("automatic_email_template_subject_length", sql`char_length(${t.subject}) between 1 and 200`),
    check("automatic_email_template_body_length", sql`char_length(${t.body}) between 1 and 10000`),
  ],
);

/**
 * One email to the applicant of one application (E05-REQ-09..12, AD-7,
 * AD-25). Recorded as `sending` before the email service sees it, then
 * settled `sent` or `failed`. `id` is also the service's idempotency key.
 * `to_email` is the address read at send time; `sent_by` is null only for
 * system sends (E04), whose `reply_to` is EMAIL_REPLY_TO or null.
 */
export const message = pgTable(
  "message",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    kind: messageKind("kind").notNull(),
    templateId: uuid("template_id").references(() => messageTemplate.id),
    toEmail: text("to_email").notNull(),
    replyTo: text("reply_to"),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: messageStatus("status").notNull().default("sending"),
    providerId: text("provider_id"),
    failure: text("failure"),
    attempts: integer("attempts").notNull().default(1),
    /**
     * True when a system send stored a copy with a personal link replaced by
     * "[personal link]" (`queueSystemMessageTx`): the stored text is not what
     * was sent, so such a message is never retried from the row.
     */
    redacted: boolean("redacted").notNull().default(false),
    /**
     * Sent to the email service as its idempotency key. The message id on the
     * first attempt; a retry after a `refused` failure gets `<id>/<attempts>`
     * (the service may answer the old key with the stored refusal); a retry
     * after `unreachable` or a stale Sending keeps it, so a lost answer never
     * delivers twice.
     */
    idempotencyKey: text("idempotency_key").notNull(),
    sentBy: uuid("sent_by").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
    sentAt: utc("sent_at"),
    /** Story 9.5 (E09-REQ-19, 22): what the email service reported after the send, and when (its event time). Nothing else of the event is kept. */
    delivery: text("delivery"),
    deliveryAt: utc("delivery_at"),
    /** Story 9.4 (E09-REQ-11): while `scheduled`, when the hold ends; null in every other status. */
    sendAfter: utc("send_after"),
    /** Story 9.4 (E09-REQ-16): one decision batch's messages share this id, so Cancel all can find them. */
    batchId: uuid("batch_id"),
    /** Story 9.4 (E09-REQ-12): who cancelled it (null when the dashboard did) and why. */
    cancelledBy: uuid("cancelled_by").references(() => user.id),
    cancelReason: text("cancel_reason"),
    /** Epic 16, story 9: the time a person picked for a message set to send later; null for the 5-minute undo window. */
    scheduledFor: utc("scheduled_for"),
    /** Epic 16, story 9: why a send-later message was not sent at its time. It stays Scheduled until a person acts. */
    heldReason: text("held_reason"),
  },
  (t) => [
    index("message_application_created_idx").on(t.applicationId, t.createdAt),
    // Not on the enum value: a migration can't use an enum value it added in the same transaction.
    index("message_send_after_idx").on(t.sendAfter).where(sql`${t.sendAfter} is not null`),
    index("message_batch_idx").on(t.batchId).where(sql`${t.batchId} is not null`),
    check("message_send_after_when_scheduled", sql`(${t.status}::text = 'scheduled') = (${t.sendAfter} is not null)`),
    check("message_cancel_when_cancelled", sql`(${t.status}::text = 'cancelled') = (${t.cancelReason} is not null)`),
    check("message_cancel_reason_allowed", sql`${t.cancelReason} is null or ${t.cancelReason} in ('sender', 'archived', 'no_decision', 'decision_changed', 'file_removed', 'no_message_chosen', 'address_changed')`),
    check("message_held_only_when_scheduled", sql`${t.heldReason} is null or (${t.status}::text = 'scheduled' and ${t.scheduledFor} is not null)`),
    check(
      "message_held_reason_allowed",
      sql`${t.heldReason} is null or ${t.heldReason} in ('archived', 'no_decision', 'decision_changed', 'outcome_changed', 'already_told', 'address_changed', 'file_removed', 'no_message_chosen')`,
    ),
    index("message_provider_id_idx").on(t.providerId).where(sql`${t.providerId} is not null`),
    check("message_delivery_allowed", sql`${t.delivery} is null or ${t.delivery} in ('delivered', 'bounced', 'complained')`),
    check("message_delivery_with_time", sql`(${t.delivery} is null) = (${t.deliveryAt} is null)`),
    check("message_sent_at_when_sent", sql`(${t.status} = 'sent') = (${t.sentAt} is not null)`),
    check("message_attempts_positive", sql`${t.attempts} >= 1`),
    check("message_failure_when_failed", sql`(${t.status} = 'failed') = (${t.failure} is not null)`),
    check("message_failure_allowed", sql`${t.failure} is null or ${t.failure} in ('refused', 'unreachable')`),
    check("message_subject_length", sql`char_length(${t.subject}) between 1 and 200`),
    check("message_body_length", sql`char_length(${t.body}) between 1 and 10000`),
  ],
);

/**
 * A file attached to a message (Epic 16, story 9): exactly one of a document on the application or a company file.
 * The name, type and size are kept as sent. Applicant data: purged and exported with its message.
 */
export const messageAttachment = pgTable(
  "message_attachment",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => message.id),
    position: integer("position").notNull(),
    documentId: uuid("document_id").references(() => document.id),
    companyFileId: uuid("company_file_id").references(() => companyFile.id),
    fileName: text("file_name").notNull(),
    mediaType: text("media_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.messageId, t.position] }),
    index("message_attachment_document_idx").on(t.documentId).where(sql`${t.documentId} is not null`),
    check("message_attachment_one_source", sql`(${t.documentId} is null) <> (${t.companyFileId} is null)`),
  ],
);

/**
 * A contact made outside the app's messages (E05-REQ-28..30, story 5.3): a
 * call, an outside email, a meeting. Applicant data: E06 purges it with its
 * application. `contacted_on` is a calendar date in the church's time zone
 * and counts as that whole day for the no-contact flag (AD-28).
 * `is_decision`: this contact told the candidate the decision (D8).
 * `decision_marked_at`: when it was marked as the decision (logged with the
 * tick, or a correction turned it on); null when the tick is off. It counts
 * as told only for a decision made at or before that moment (E05-REQ-42).
 * A decision contact with no mark (written by code older than migration 0028
 * while it deployed) counts from `created_at`, so the check allows it.
 * The person who logged it, or an admin, may correct `contacted_on` and the
 * tick (D12, story 5.5); `way` and `note` stay as logged.
 */
export const loggedContact = pgTable(
  "logged_contact",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    contactedOn: date("contacted_on", { mode: "string" }).notNull(),
    way: contactWay("way").notNull(),
    note: text("note"),
    isDecision: boolean("is_decision").notNull().default(false),
    decisionMarkedAt: utc("decision_marked_at"),
    loggedBy: uuid("logged_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("logged_contact_application_idx").on(t.applicationId, t.contactedOn),
    check("logged_contact_note_length", sql`${t.note} is null or char_length(${t.note}) between 1 and 1000`),
    check("logged_contact_decision_marked", sql`${t.decisionMarkedAt} is null or ${t.isDecision}`),
  ],
);

/**
 * Epic 16, story 3: the private reply address of one conversation (a candidate and the staff member who wrote; no
 * user for automatic emails). `token` is random and unguessable: mail to `r-<token>@<inbound domain>` is matched by
 * it alone, never by who it says it is from. Applicant data: purged with its application, never exported.
 */
export const replyAddress = pgTable(
  "reply_address",
  {
    token: text("token").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    userId: uuid("user_id").references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("reply_address_conversation_idx").on(t.applicationId, sql`coalesce(${t.userId}, '00000000-0000-0000-0000-000000000000'::uuid)`)],
);

/**
 * Epic 16, story 3: a candidate's emailed reply, as plain text. Untrusted: shown escaped, never as HTML.
 * Applicant data: purged and exported with its application.
 */
export const messageReply = pgTable(
  "message_reply",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => application.id),
    /** Who wrote the message being answered; null for an automatic email. */
    userId: uuid("user_id").references(() => user.id),
    providerEmailId: text("provider_email_id").notNull(),
    fromEmail: text("from_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    /** An out-of-office or other machine answer: shown, but not a "New reply". */
    automatic: boolean("automatic").notNull().default(false),
    /** The files that came with it: the ones kept are also documents on the application. */
    files: jsonb("files").$type<ReplyFile[]>().notNull().default([]),
    receivedAt: utc("received_at").notNull().defaultNow(),
    openedAt: utc("opened_at"),
    /** When the staff copy was emailed (or deliberately not, past the daily limit); null while it is still owed. */
    copySentAt: utc("copy_sent_at"),
  },
  (t) => [
    uniqueIndex("message_reply_provider_idx").on(t.providerEmailId),
    index("message_reply_application_idx").on(t.applicationId, t.receivedAt),
    index("message_reply_unopened_idx").on(t.applicationId).where(sql`${t.openedAt} is null and not ${t.automatic}`),
    check("message_reply_body_length", sql`char_length(${t.body}) <= 20000`),
  ],
);

/**
 * Epic 16, story 3: one row per received email, so a repeated delivery does nothing twice and the daily limits can be
 * counted. No applicant data: the email service's id, what was done, and when.
 */
export const inboundEmail = pgTable(
  "inbound_email",
  {
    providerEmailId: text("provider_email_id").primaryKey(),
    outcome: text("outcome").notNull(),
    receivedAt: utc("received_at").notNull().defaultNow(),
  },
  (t) => [
    index("inbound_email_outcome_idx").on(t.outcome, t.receivedAt),
    check("inbound_email_outcome_allowed", sql`${t.outcome} in ('pending', 'forwarding', 'reply', 'forwarded', 'not_forwarded', 'dropped')`),
  ],
);
