// The portal home's tables: its links, the pinned notice and "Getting started" progress.

import { sql } from "drizzle-orm";
import { check, date, integer, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { progressStates, type ProgressItem, type ProgressState } from "./getting-started-model";
import { portalPlaces, type PortalIcon, type PortalPlace } from "./portal-model";
import { utc, listOf } from "./column-types";
import { user } from "./schema";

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
