import { boolean, index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// One schema for the epic. Better Auth reads and writes these tables through the
// Drizzle adapter; property names are the field names Better Auth expects.
// IDs are UUID v7 (generated in the app); timestamps are stored in UTC.

export const appRoles = ["admin", "hiring_manager", "interviewer"] as const;
export type AppRole = (typeof appRoles)[number];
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
