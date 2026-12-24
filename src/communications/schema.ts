import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, integer, jsonb, pgTable, smallint, text, timestamp, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { user } from "@/src/core/schema";

/**
 * Communications (epic 22, migration 0078). Every table the epic needs, so 22.2 (design work) and 22.3 (requests)
 * need no migration of their own. People are referenced without cascade. Nothing here refers to an applicant.
 */

const stamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({ dataType: () => "bytea" });

/** One row (id 1). With no row the module is closed to everyone. */
export const communicationSettings = pgTable(
  "communication_settings",
  {
    id: smallint("id").primaryKey().default(1),
    openTo: text("open_to").notNull().default("nobody"),
    /** Story 22.2: the design team's own form, empty until someone sets it. Never in the repository. */
    designUrl: text("design_url").notNull().default(""),
    /** Story 22.12: how early to ask, `Deadlines` in deadlines.ts. Null until someone changes them: the first ones. */
    deadlines: jsonb("deadlines"),
    updatedBy: uuid("updated_by").references(() => user.id),
    updatedAt: stamps.updatedAt,
  },
  (t) => [
    check("communication_settings_one_row", sql`${t.id} = 1`),
    check("communication_settings_open_to_allowed", sql`${t.openTo} in ('nobody', 'admins', 'everyone')`),
  ],
);

/** A place things go out: its weekday (null: none, a ready-by day), spots a week (null: no limit), order. */
export const communicationPlace = pgTable(
  "communication_place",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    /** The Calendar column: places sharing it share a column. */
    columnName: text("column_name").notNull(),
    icon: text("icon").notNull(),
    /** 0 Sunday to 6 Saturday. */
    weekday: smallint("weekday"),
    spots: integer("spots"),
    position: integer("position").notNull(),
    inUse: boolean("in_use").notNull().default(true),
    /** Takes the first days of a promotion, not the last (the featured email). */
    firstOnly: boolean("first_only").notNull().default(false),
    /** An item here on a day is not also in that place that day. */
    insteadOf: uuid("instead_of").references((): AnyPgColumn => communicationPlace.id),
  },
  (t) => [
    check("communication_place_weekday_range", sql`${t.weekday} is null or ${t.weekday} between 0 and 6`),
    check("communication_place_spots_positive", sql`${t.spots} is null or ${t.spots} > 0`),
  ],
);

/** How many weeks a level uses a place. No row: the level does not suggest it. */
export const communicationLevel = pgTable(
  "communication_level",
  {
    placeId: uuid("place_id")
      .notNull()
      .references(() => communicationPlace.id),
    level: smallint("level").notNull(),
    weeks: smallint("weeks").notNull(),
  },
  (t) => [
    unique("communication_level_one").on(t.placeId, t.level),
    check("communication_level_range", sql`${t.level} between 1 and 5`),
    check("communication_level_weeks_range", sql`${t.weeks} between 1 and 52`),
  ],
);

export const communicationItem = pgTable(
  "communication_item",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    audience: text("audience").notNull().default(""),
    /** Null for something added straight to the plan (story 22.11): every day of it was chosen by a person. */
    level: smallint("level"),
    /** Null for something ongoing, which has a start day and a number of weeks instead. */
    eventDate: date("event_date"),
    eventTime: text("event_time"),
    ongoingStart: date("ongoing_start"),
    ongoingWeeks: smallint("ongoing_weeks"),
    /** Only people with manage access read these. */
    notes: text("notes").notNull().default(""),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => user.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    /** The church day the places were last filled in: what no longer fitted is told from this day. */
    datedOn: date("dated_on").notNull(),
    /** The event something added straight to the plan is for, whose day is then its event date. */
    planningCenterEventId: text("planning_center_event_id"),
    version: integer("version").notNull().default(1),
    ...stamps,
  },
  (t) => [
    check("communication_item_level_range", sql`${t.level} between 1 and 5`),
    check(
      "communication_item_when",
      sql`(${t.eventDate} is not null and ${t.ongoingStart} is null and ${t.ongoingWeeks} is null) or (${t.eventDate} is null and ${t.ongoingStart} is not null and ${t.ongoingWeeks} between 1 and 52) or (${t.level} is null and ${t.ongoingStart} is null and ${t.ongoingWeeks} is null)`,
    ),
    index("communication_item_event_idx").on(t.planningCenterEventId),
  ],
);

export const communicationItemPlace = pgTable(
  "communication_item_place",
  {
    id: uuid("id").primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => communicationItem.id, { onDelete: "cascade" }),
    placeId: uuid("place_id")
      .notNull()
      .references(() => communicationPlace.id),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => user.id),
    state: text("state").notNull().default("to_do"),
    /** A short line such as how many to print. */
    detail: text("detail").notNull().default(""),
    version: integer("version").notNull().default(1),
    ...stamps,
  },
  (t) => [
    unique("communication_item_place_one").on(t.itemId, t.placeId),
    check("communication_item_place_state_allowed", sql`${t.state} in ('to_do', 'ready')`),
  ],
);

export const communicationItemDate = pgTable(
  "communication_item_date",
  {
    id: uuid("id").primaryKey(),
    itemPlaceId: uuid("item_place_id")
      .notNull()
      .references(() => communicationItemPlace.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    byHand: boolean("by_hand").notNull().default(false),
  },
  (t) => [unique("communication_item_date_one").on(t.itemPlaceId, t.day), index("communication_item_date_day_idx").on(t.day)],
);

/** Design work for an item and its brief (22.2). Not read since 22.7, which copied it to `communication_design_work`; it goes in a later release. */
export const communicationDesign = pgTable(
  "communication_design",
  {
    id: uuid("id").primaryKey(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => communicationItem.id, { onDelete: "cascade" }),
    state: text("state").notNull().default("to_send"),
    sentOn: date("sent_on"),
    firstDraftOn: date("first_draft_on"),
    finalOn: date("final_on"),
    brief: jsonb("brief").notNull().default({}),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    ...stamps,
  },
  (t) => [
    index("communication_design_item_idx").on(t.itemId),
    check("communication_design_state_allowed", sql`${t.state} in ('to_send', 'with_design', 'draft_back', 'approved')`),
  ],
);

/** A staff member asking for something (22.3). */
export const communicationRequest = pgTable(
  "communication_request",
  {
    id: uuid("id").primaryKey(),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => user.id),
    what: text("what").notNull(),
    audience: text("audience").notNull().default(""),
    onDate: date("on_date"),
    details: text("details").notNull().default(""),
    state: text("state").notNull().default("new"),
    reply: text("reply").notNull().default(""),
    itemId: uuid("item_id").references(() => communicationItem.id, { onDelete: "set null" }),
    handledBy: uuid("handled_by").references(() => user.id),
    /** Story 22.5: what they need and what they told us, `Answers` in request.ts. Empty on requests made before it. */
    answers: jsonb("answers").notNull().default({}),
    /** Story 22.12: the deadlines it was sent under. Null on requests from before them: the first ones. */
    deadlines: jsonb("deadlines"),
    /** Story 22.6: whose turn it is out of turn. `asker`: we asked them something. `us`: something changed after a yes. */
    waitingOn: text("waiting_on"),
    /** When the asker saw the answer (story 22.3, migration 0079). Null: they have not. */
    answerSeenAt: timestamp("answer_seen_at", { withTimezone: true }),
    ...stamps,
  },
  (t) => [
    index("communication_request_state_idx").on(t.state),
    check("communication_request_state_allowed", sql`${t.state} in ('new', 'accepted', 'declined')`),
    check("communication_request_waiting_on_allowed", sql`${t.waitingOn} in ('asker', 'us')`),
  ],
);

/** Story 22.6: a line between the asker and whoever answers. */
export const communicationRequestNote = pgTable(
  "communication_request_note",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => communicationRequest.id, { onDelete: "cascade" }),
    byId: uuid("by_id")
      .notNull()
      .references(() => user.id),
    body: text("body").notNull(),
    createdAt: stamps.createdAt,
  },
  (t) => [index("communication_request_note_request_idx").on(t.requestId)],
);

/** Story 22.6: one thing to make for a request, with one person. */
export const communicationJob = pgTable(
  "communication_job",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => communicationRequest.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => user.id),
    dueOn: date("due_on"),
    doneOn: date("done_on"),
    /** Where the finished thing is: the sign-up page, the file. */
    link: text("link").notNull().default(""),
    ...stamps,
  },
  (t) => [
    unique("communication_job_one").on(t.requestId, t.kind),
    index("communication_job_owner_idx").on(t.ownerId),
    check("communication_job_kind_allowed", sql`${t.kind} in ('design', 'signup', 'video', 'other')`),
  ],
);

/** Story 22.7: a design job's brief and when it was sent. Without a row it has not been touched yet. The job's `done_on` says it is done; drafts are looked at and approved with the design team, not here. */
export const communicationDesignWork = pgTable(
  "communication_design_work",
  {
    jobId: uuid("job_id")
      .primaryKey()
      .references(() => communicationJob.id, { onDelete: "cascade" }),
    sentOn: date("sent_on"),
    firstDraftOn: date("first_draft_on"),
    finalOn: date("final_on"),
    /** `StoredBrief` in design.ts. */
    brief: jsonb("brief").notNull().default({}),
    /** Where the asker can see the draft, once they are asked to check its facts. */
    draftLink: text("draft_link").notNull().default(""),
    /** What the asker says of the facts on this draft. Null: nothing yet. */
    facts: text("facts"),
    factsNote: text("facts_note").notNull().default(""),
    ...stamps,
  },
  (t) => [
    check("communication_design_work_facts_allowed", sql`${t.facts} in ('right', 'wrong')`),
  ],
);

/**
 * Story 22.9: the church's own Planning Center key, one row (id 1), sealed (src/platform/secret-box.ts). It is never
 * shown again once saved. No row: not connected.
 */
export const planningCenterConnection = pgTable(
  "planning_center_connection",
  {
    id: smallint("id").primaryKey().default(1),
    sealed: bytea("sealed").notNull(),
    connectedBy: uuid("connected_by")
      .notNull()
      .references(() => user.id),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull(),
    /** When its events were last asked for, whether or not that worked. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    /** When they were last read: how old the copy is. */
    readAt: timestamp("read_at", { withTimezone: true }).notNull(),
    /** Planning Center no longer accepts the key. */
    refused: boolean("refused").notNull().default(false),
  },
  (t) => [check("planning_center_connection_one_row", sql`${t.id} = 1`)],
);

/**
 * Story 22.9: a copy of the events in Planning Center, one row an event however often it meets. `onDate` is the first
 * day it was seen with, so a course does not come up again each week. Only ever read from there; nothing is sent back.
 */
export const planningCenterEvent = pgTable(
  "planning_center_event",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    onDate: date("on_date").notNull(),
    time: text("time").notNull().default(""),
    place: text("place").notNull().default(""),
    /** Published, and not something that comes round every week or month. */
    listed: boolean("listed").notNull(),
    /** Someone said it needs no plan. */
    skippedAt: timestamp("skipped_at", { withTimezone: true }),
    /** What was asked for it. A request taken back leaves it without a plan again. */
    requestId: uuid("request_id").references(() => communicationRequest.id, { onDelete: "set null" }),
    updatedAt: stamps.updatedAt,
  },
  (t) => [index("planning_center_event_date_idx").on(t.onDate), index("planning_center_event_request_idx").on(t.requestId)],
);
