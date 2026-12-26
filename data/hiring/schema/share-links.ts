// The tables for share links, what is on them and who opened them.

import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, utc } from "@/data/core/column-types";
import { user } from "@/data/core/schema";
import { role } from "./roles";
import { application } from "./applications";

/** Why a share link stopped (AD-24, E03-REQ-20, 21). */
export const shareLinkRevokeReasons = ["revoked", "role_ended"] as const;
export type ShareLinkRevokeReason = (typeof shareLinkRevokeReasons)[number];

/**
 * A read-only share link for one role (story 3.3, E03-REQ-15..24, AD-24).
 * Only SHA-256 of the token is stored; the address is shown once. Revocation
 * is stored on the link (never derived from the role), so a reopened role
 * does not revive its links. Purged with the role's records (E06).
 */
export const shareLink = pgTable(
  "share_link",
  {
    id: uuid("id").primaryKey(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => role.id),
    label: text("label").notNull(),
    tokenHash: bytea("token_hash").notNull(),
    revokedAt: utc("revoked_at"),
    revokedBy: uuid("revoked_by").references(() => user.id),
    revokeReason: text("revoke_reason").$type<ShareLinkRevokeReason>(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: utc("created_at").notNull().defaultNow(),
    updatedAt: utc("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("share_link_token_hash_unique").on(t.tokenHash),
    unique("share_link_id_role_unique").on(t.id, t.roleId),
    index("share_link_role_id_idx").on(t.roleId),
    check("share_link_token_hash_length", sql`octet_length(${t.tokenHash}) = 32`),
    check("share_link_label_length", sql`char_length(${t.label}) between 1 and 60`),
    check("share_link_revoked_with_reason", sql`(${t.revokedAt} is null) = (${t.revokeReason} is null)`),
    check("share_link_revoke_reason_allowed", sql`${t.revokeReason} is null or ${t.revokeReason} in ('revoked', 'role_ended')`),
  ],
);

/**
 * One application picked on a share link (E03-REQ-18). `role_id` ties the
 * pick to the link's role through both composite foreign keys (T18).
 * Applicant data: purged with the application (E06).
 */
export const shareLinkApplication = pgTable(
  "share_link_application",
  {
    shareLinkId: uuid("share_link_id").notNull(),
    roleId: uuid("role_id").notNull(),
    applicationId: uuid("application_id").notNull(),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => user.id),
    addedAt: utc("added_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "share_link_application_pk", columns: [t.shareLinkId, t.applicationId] }),
    foreignKey({ name: "share_link_application_link_role_fk", columns: [t.shareLinkId, t.roleId], foreignColumns: [shareLink.id, shareLink.roleId] }),
    foreignKey({
      name: "share_link_application_application_role_fk",
      columns: [t.applicationId, t.roleId],
      foreignColumns: [application.id, application.roleId],
    }),
    index("share_link_application_application_id_idx").on(t.applicationId),
  ],
);

/**
 * A name typed on a share link (E03-REQ-26): one row per name step, with the
 * first and last open (E03-REQ-24). The name identifies; it does not
 * authenticate (T14). Purged with the role's records (E06).
 */
export const shareLinkViewer = pgTable(
  "share_link_viewer",
  {
    id: uuid("id").primaryKey(),
    shareLinkId: uuid("share_link_id")
      .notNull()
      .references(() => shareLink.id),
    name: text("name").notNull(),
    firstSeenAt: utc("first_seen_at").notNull().defaultNow(),
    lastSeenAt: utc("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    index("share_link_viewer_share_link_id_idx").on(t.shareLinkId),
    check("share_link_viewer_name_length", sql`char_length(${t.name}) between 1 and 80`),
  ],
);
