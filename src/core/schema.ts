import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { appRoles, type AppRole } from "./app-roles";
import { documentMediaTypes, MAX_DOCUMENT_BYTES, type DocumentMediaType } from "./document-types";

// One schema for the epic. Better Auth reads and writes these tables through the
// Drizzle adapter; property names are the field names Better Auth expects.
// IDs are UUID v7 (generated in the app); timestamps are stored in UTC.

export { appRoles, type AppRole };
export const appRole = pgEnum("app_role", appRoles);

const utc = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** A staff user. Keyed to email (AD-2) so Google sign-in can attach later. */
export const user = pgTable("user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  appRole: appRole("app_role").notNull().default("interviewer"),
  active: boolean("active").notNull().default(true),
  createdAt: utc("created_at").notNull().defaultNow(),
  updatedAt: utc("updated_at").notNull().defaultNow(),
});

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
    email: text("email"),
    phone: text("phone"),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("person_email_lower_idx").on(sql`lower(${t.email})`).where(sql`${t.email} is not null`)],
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
