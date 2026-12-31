import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "@/data/core/schema";
import { communicationRequest } from "./schema";

/**
 * Story 22.13: a file or a link given with a request, as inspiration or as something to work with. Stored files are in
 * the private bucket. A file picked and not sent yet has no request and belongs only to whoever added it.
 */
export const communicationAttachment = pgTable(
  "communication_attachment",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id").references(() => communicationRequest.id, { onDelete: "cascade" }),
    spot: text("spot").notNull(),
    position: integer("position").notNull().default(0),
    /** Either a link, or a stored file with what it is. */
    link: text("link"),
    storageKey: text("storage_key"),
    /** The name the file came with; empty for a link. */
    name: text("name").notNull().default(""),
    mediaType: text("media_type"),
    sizeBytes: integer("size_bytes"),
    /** A small JPEG of a picture, when the browser could make one. */
    thumbnailKey: text("thumbnail_key"),
    note: text("note").notNull().default(""),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("communication_attachment_request_idx").on(t.requestId),
    index("communication_attachment_unsent_idx").on(t.addedBy).where(sql`${t.requestId} is null`),
    unique("communication_attachment_storage_key").on(t.storageKey),
    check("communication_attachment_spot_allowed", sql`${t.spot} in ('inspiration', 'extra', 'print')`),
    check("communication_attachment_one_thing", sql`(${t.link} is null) <> (${t.storageKey} is null)`),
    check("communication_attachment_file_whole", sql`${t.storageKey} is null or (${t.mediaType} is not null and ${t.sizeBytes} is not null and ${t.name} <> '')`),
    check("communication_attachment_link_length", sql`char_length(${t.link}) <= 500`),
    check("communication_attachment_note_length", sql`char_length(${t.note}) <= 200`),
    check("communication_attachment_key_shape", sql`${t.storageKey} ~ '^[a-z]+/[0-9a-f-]{36}$'`),
    check("communication_attachment_small_key_shape", sql`${t.thumbnailKey} ~ '^[a-z]+/[0-9a-f-]{36}$'`),
  ],
);
