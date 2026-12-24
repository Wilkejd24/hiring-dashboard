import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { appRoles, communicationsLevels, onboardingLevels, receiptsLevels, type AppRole, type CommunicationsLevel, type OnboardingLevel, type ReceiptsLevel } from "./app-roles";
import { documentMediaTypes, MAX_DOCUMENT_BYTES, type DocumentMediaType } from "./document-types";
import { progressStates, type ProgressItem, type ProgressState } from "./getting-started-model";
import { portalPlaces, type PortalIcon, type PortalPlace } from "./portal-model";

// One schema for the epic. Better Auth reads and writes these tables through the
// Drizzle adapter; property names are the field names Better Auth expects.
// IDs are UUID v7 (generated in the app); timestamps are stored in UTC.

export { appRoles, type AppRole };
export const appRole = pgEnum("app_role", appRoles);

const oneOf = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));
const utc = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** A staff user. Keyed to email (AD-2) so Google sign-in can attach later. */
export const user = pgTable("user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  appRole: appRole("app_role").notNull(),
  active: boolean("active").notNull().default(true),
  /** Epic 16 story 1: off when this person turned every new-applicant email off. */
  applicantAlerts: boolean("applicant_alerts").notNull().default(true),
  /** Epic 16 story 7: off when this person turned mention emails off. */
  mentionEmails: boolean("mention_emails").notNull().default(true),
  /**
   * Story 21.1: finance access, a switch on the person apart from their app role. No role brings it
   * (src/identity/permissions.ts).
   */
  financeAccess: boolean("finance_access").notNull().default(false),
  /** Story 22.1: may change the communications plan. Since story 19.22 every save sets it from the level below. */
  communicationsAccess: boolean("communications_access").notNull().default(false),
  /** Story 19.22: how far this person may go in each module; hiring's level is `app_role`. Off unless someone sets it. */
  onboardingLevel: text("onboarding_level").$type<OnboardingLevel>().notNull().default("off"),
  receiptsLevel: text("receipts_level").$type<ReceiptsLevel>().notNull().default("off"),
  communicationsLevel: text("communications_level").$type<CommunicationsLevel>().notNull().default("off"),
  createdAt: utc("created_at").notNull().defaultNow(),
  updatedAt: utc("updated_at").notNull().defaultNow(),
}, (t) => [
  check("user_onboarding_level_allowed", sql`${t.onboardingLevel} in (${oneOf(onboardingLevels)})`),
  check("user_receipts_level_allowed", sql`${t.receiptsLevel} in (${oneOf(receiptsLevels)})`),
  check("user_communications_level_allowed", sql`${t.communicationsLevel} in (${oneOf(communicationsLevels)})`),
]);

export const session = pgTable(
  "session",
  {
    id: uuid("id").primaryKey(),
    expiresAt: utc("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

/** Sign-in methods linked to a user (Google later). No passwords are stored. */
export const account = pgTable(
  "account",
  {
    id: uuid("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: utc("access_token_expires_at"),
    refreshTokenExpiresAt: utc("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

/**
 * Pending sign-in links. `identifier` holds only a hash of the link's token.
 * `id` is text, not uuid: Better Auth also writes short-lived lock rows here
 * whose ids are hash-derived rather than UUIDs. New rows still get UUID v7 ids.
 */
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: utc("expires_at").notNull(),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const auditOutcomes = ["allowed", "refused"] as const;
export type AuditOutcome = (typeof auditOutcomes)[number];
export const auditOutcome = pgEnum("audit_outcome", auditOutcomes);

/**
 * Every allowed read or change and every refusal (INV-9). Append-only: the app
 * has no update or delete for it, and a database trigger refuses both.
 * `action` is `noun.verb`; `recordId` is text so later record kinds fit.
 */
export const auditEvent = pgTable(
  "audit_event",
  {
    id: uuid("id").primaryKey(),
    occurredAt: utc("occurred_at").notNull().defaultNow(),
    actorUserId: uuid("actor_user_id").references(() => user.id),
    action: text("action").notNull(),
    outcome: auditOutcome("outcome").notNull(),
    recordType: text("record_type").notNull(),
    recordId: text("record_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index("audit_event_occurred_at_idx").on(t.occurredAt),
    index("audit_event_actor_user_id_idx").on(t.actorUserId),
    index("audit_event_record_id_idx").on(t.recordId),
  ],
);

/**
 * A person: an applicant now, an employee in a later HR initiative (AD-14).
 * Email is stored trimmed and lowercased; one person per email address.
 * Applicant data: E06 purges it.
 */
export const person = pgTable(
  "person",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    /**
     * Story 15.1 (hiring manager, 2026-12-16): the first and last name as given on the public form, for people it
     * created; null for earlier rows and staff-added people. `name` stays the full name ("First Last") everywhere.
     */
    firstName: text("first_name"),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
    /**
     * Story 6.11 (E06-REQ-28): set while the person is archived (added by
     * mistake). Every staff list, count and share link leaves them out;
     * retention and legal holds are unchanged.
     */
    archivedAt: utc("archived_at"),
    archivedBy: uuid("archived_by").references(() => user.id),
  },
  (t) => [
    uniqueIndex("person_email_lower_idx").on(sql`lower(${t.email})`).where(sql`${t.email} is not null`),
    check("person_archived_together", sql`(${t.archivedAt} is null) = (${t.archivedBy} is null)`),
  ],
);

const mediaTypeList = sql.raw(documentMediaTypes.map((t) => `'${t}'`).join(", "));

/**
 * A stored file that belongs to a person (AD-14, AD-16). The bytes live in
 * private file storage under `storage_key` (`documents/<id>`); the name is
 * kept here only, never in the key or the audit log. Removal sets
 * `removed_at`: the row and the stored object stay until E06 purges them.
 * Applicant data: E06 purges it.
 */
export const document = pgTable(
  "document",
  {
    id: uuid("id").primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id),
    storageKey: text("storage_key").notNull(),
    fileName: text("file_name").notNull(),
    mediaType: text("media_type").$type<DocumentMediaType>().notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => user.id),
    uploadedAt: utc("uploaded_at").notNull().defaultNow(),
    removedAt: utc("removed_at"),
    removedBy: uuid("removed_by").references(() => user.id),
  },
  (t) => [
    uniqueIndex("document_storage_key_idx").on(t.storageKey),
    index("document_person_id_idx").on(t.personId),
    check("document_media_type_allowed", sql`${t.mediaType} in (${mediaTypeList})`),
    check("document_size_bytes_range", sql`${t.sizeBytes} > 0 and ${t.sizeBytes} <= ${sql.raw(String(MAX_DOCUMENT_BYTES))}`),
    check("document_removed_by_with_removed_at", sql`${t.removedAt} is not null or ${t.removedBy} is null`),
  ],
);

/** Postgres full-text vector; only ever generated by the database (AD-18). */
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/** Where a document's text stands for search (story 2.5, AD-17). */
export const documentTextStatuses = ["pending", "searchable", "not_searchable"] as const;
export type DocumentTextStatus = (typeof documentTextStatuses)[number];

/** How the text was read: the PDF text layer or a text file, OCR only, or both. */
export const documentTextMethods = ["text", "ocr", "mixed"] as const;
export type DocumentTextMethod = (typeof documentTextMethods)[number];

const listOf = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

/**
 * The text read from one document, for search only (AD-17, AD-18). Written by
 * the text extraction job (the `system` actor); reached only through search
 * snippets behind `candidate.search`: no route serves the raw text. `attempts`
 * counts claims, so the upload path and the sweep never run one row at once.
 * Applicant data: E06 purges it.
 */
export const documentText = pgTable(
  "document_text",
  {
    documentId: uuid("document_id")
      .primaryKey()
      .references(() => document.id),
    status: text("status").$type<DocumentTextStatus>().notNull().default("pending"),
    method: text("method").$type<DocumentTextMethod>(),
    body: text("body"),
    search: tsvector("search").generatedAlwaysAs(sql`to_tsvector('english', coalesce("body", ''))`),
    attempts: integer("attempts").notNull().default(0),
    ocrPages: integer("ocr_pages").notNull().default(0),
    errorCode: text("error_code"),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("document_text_search_idx").using("gin", t.search),
    index("document_text_status_updated_idx").on(t.status, t.updatedAt),
    check("document_text_status_allowed", sql`${t.status} in (${listOf(documentTextStatuses)})`),
    check("document_text_method_allowed", sql`${t.method} is null or ${t.method} in (${listOf(documentTextMethods)})`),
    check("document_text_attempts_not_negative", sql`${t.attempts} >= 0`),
    check("document_text_ocr_pages_not_negative", sql`${t.ocrPages} >= 0`),
  ],
);

/** Story 19.3: a link on the portal home. Church setup, not applicant data; only `portal.manage` writes it. */
export const portalLink = pgTable(
  "portal_link",
  {
    id: uuid("id").primaryKey(),
    place: text("place").$type<PortalPlace>().notNull(),
    name: text("name").notNull(),
    line: text("line"),
    url: text("url").notNull(),
    icon: text("icon").$type<PortalIcon>().notNull(),
    /** Order within its place, lowest first. */
    position: integer("position").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("portal_link_place_allowed", sql`${t.place} in (${listOf(portalPlaces)})`),
    check("portal_link_url_https", sql`${t.url} like 'https://%'`),
  ],
);

/** Story 19.3: the one pinned notice. The id is always 1, so there is never a second. */
export const portalNotice = pgTable(
  "portal_notice",
  {
    id: integer("id").primaryKey(),
    title: text("title").notNull(),
    line: text("line"),
    /** The last church day it shows; null shows until removed. */
    lastDay: date("last_day", { mode: "string" }),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [check("portal_notice_single", sql`${t.id} = 1`)],
);

/**
 * Story 19.10: how far each person is with "Getting started": a step done or skipped, and what they answered (the card
 * hidden, a module's offer). One's own only; it holds nothing about anyone else.
 */
export const gettingStarted = pgTable(
  "getting_started",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    item: text("item").$type<ProgressItem>().notNull(),
    state: text("state").$type<ProgressState>().notNull(),
    at: utc("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.item] }), check("getting_started_state_allowed", sql`${t.state} in (${listOf(progressStates)})`)],
);
