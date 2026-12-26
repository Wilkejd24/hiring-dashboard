import { and, asc, eq, gte, inArray, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import * as z from "zod";
import { CHURCH_TIME_ZONE, churchDate } from "@/data/core/church-date";
import type { Db, Tx } from "@/data/platform/db";
import { addDays } from "./days";
import { WHAT_MAX, type EventChoice } from "./model";
import { LINE_MAX } from "./request";
import { planningCenterConnection, planningCenterEvent } from "./planning-center-schema";
import { communicationItem, communicationRequest } from "./schema";

/** Story 22.9: what is kept of Planning Center's events, and which of them still have no plan. */

/** How far ahead events are copied, and how far ahead one without a plan is brought up: the longest notice we ask for. */
export const COPY_DAYS = 183;
export const ASK_DAYS = 84;
/** An event met again this long after the day we have for it is a new run of it, to be planned afresh. */
const NEW_RUN_DAYS = 60;

export type FoundEvent = { id: string; name: string; onDate: string; time: string; place: string; listed: boolean };

const instance = z.object({
  attributes: z.object({
    name: z.string().nullish(),
    starts_at: z.string(),
    published_starts_at: z.string().nullish(),
    all_day_event: z.boolean().nullish(),
    recurrence: z.string().nullish(),
    location: z.string().nullish(),
    canceled: z.boolean().nullish(),
  }),
  relationships: z.object({ event: z.object({ data: z.object({ id: z.string() }) }) }),
});
const included = z.object({ type: z.string(), id: z.string(), attributes: z.object({ name: z.string().nullish(), visible_in_church_center: z.boolean().nullish() }) });
const page = z.object({ data: z.array(z.unknown()), included: z.array(z.unknown()).nullish() });

const clock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** Comes round by itself, so it needs no plan each time. A list of chosen dates, such as a course, does not. */
const ROUTINE = new Set(["Daily", "Weekly", "Monthly"]);

/** The events on these pages, each once with its first day from today on. A line that does not read as an event is passed over; a page that does not read at all is null. */
export function eventsOf(pages: unknown[], today: string): FoundEvent[] | null {
  const shown = new Map<string, { name: string; published: boolean }>();
  const found = new Map<string, FoundEvent & { at: number }>();
  const read = pages.map((p) => page.safeParse(p));
  if (read.some((p) => !p.success)) return null;
  for (const p of read)
    for (const raw of p.data!.included ?? []) {
      const e = included.safeParse(raw);
      if (e.success && e.data.type === "Event") shown.set(e.data.id, { name: e.data.attributes.name ?? "", published: e.data.attributes.visible_in_church_center === true });
    }
  for (const p of read)
    for (const raw of p.data!.data) {
      const one = instance.safeParse(raw);
      if (!one.success || one.data.attributes.canceled) continue;
      const a = one.data.attributes;
      const id = one.data.relationships.event.data.id;
      // The time people are told, where it differs from when the room is first used.
      const told = a.published_starts_at ? Date.parse(a.published_starts_at) : NaN;
      const at = Number.isNaN(told) ? Date.parse(a.starts_at) : told;
      const name = (a.name || shown.get(id)?.name || "").trim().slice(0, WHAT_MAX);
      if (Number.isNaN(at) || !name || churchDate(new Date(at)) < today) continue;
      const before = found.get(id);
      if (before && before.at <= at) continue;
      found.set(id, {
        id,
        name,
        at,
        onDate: churchDate(new Date(at)),
        time: a.all_day_event ? "" : clock.format(new Date(at)).replace(/\s/g, " "),
        // "Name of the place - its street address": the name is enough.
        place: (a.location ?? "").split(" - ")[0]!.trim().slice(0, LINE_MAX),
        listed: shown.get(id)?.published === true && !ROUTINE.has(a.recurrence ?? "None"),
      });
    }
  return [...found.values()].map(({ id, name, onDate, time, place, listed }) => ({ id, name, onDate, time, place, listed }));
}

/** Brings the copy up to date with all that is on the calendar from today on. */
export async function keepEventsTx(tx: Tx, events: FoundEvent[], today: string) {
  const was = new Map((await tx.select().from(planningCenterEvent)).map((e) => [e.id, e]));
  const at = new Date();
  for (const e of events) {
    const old = was.get(e.id);
    if (!old) {
      await tx.insert(planningCenterEvent).values({ ...e, updatedAt: at }).onConflictDoNothing();
      continue;
    }
    // One already under way keeps the day it began on. Something routine is only ever as good as its next time.
    const begun = old.onDate < today && e.listed;
    const again = begun && e.onDate > addDays(old.onDate, NEW_RUN_DAYS);
    const day = begun && !again ? { onDate: old.onDate, time: old.time } : { onDate: e.onDate, time: e.time };
    await tx
      .update(planningCenterEvent)
      .set({ name: e.name, place: e.place, listed: e.listed, ...day, ...(again ? { skippedAt: null, requestId: null } : {}), updatedAt: at })
      .where(eq(planningCenterEvent.id, e.id));
    // What was added for the last run is not a plan for the new one, and keeps the day it had.
    if (again) await tx.update(communicationItem).set({ planningCenterEventId: null }).where(eq(communicationItem.planningCenterEventId, e.id));
  }
  // Something added for an event (story 22.11) follows it to its new day.
  await tx
    .update(communicationItem)
    .set({ eventDate: sql`${planningCenterEvent.onDate}` })
    .from(planningCenterEvent)
    .where(and(eq(communicationItem.planningCenterEventId, planningCenterEvent.id), sql`${communicationItem.eventDate} is distinct from ${planningCenterEvent.onDate}`));
  // Taken off the calendar there, routine and over, or long past.
  const kept = events.map((e) => e.id);
  await tx.delete(planningCenterEvent).where(and(gte(planningCenterEvent.onDate, today), kept.length > 0 ? notInArray(planningCenterEvent.id, kept) : undefined));
  await tx.delete(planningCenterEvent).where(and(or(lt(planningCenterEvent.onDate, addDays(today, -366)), and(lt(planningCenterEvent.onDate, today), eq(planningCenterEvent.listed, false))), kept.length > 0 ? notInArray(planningCenterEvent.id, kept) : undefined));
}

export type EventRow = typeof planningCenterEvent.$inferSelect & { planned: boolean; itemId: string | null };

/** Events from `from` to `to`. One is planned when something was asked for it, or something of the same name is already there for that day. */
export async function listEvents(db: Db | Tx, from: string, to: string): Promise<EventRow[]> {
  // The columns are written out: inside the subqueries both tables need their names.
  const onPlan = sql`exists (select 1 from "communication_item" i where lower(i."title") = lower("planning_center_event"."name") and i."event_date" = "planning_center_event"."on_date")`;
  // Something added straight to the plan for it (story 22.11).
  const added = sql`exists (select 1 from "communication_item" a where a."planning_center_event_id" = "planning_center_event"."id")`;
  const requested = sql`exists (select 1 from "communication_request" r where lower(r."what") = lower("planning_center_event"."name") and r."on_date" = "planning_center_event"."on_date")`;
  const asked = alias(communicationRequest, "asked");
  const rows = await db
    .select({ event: planningCenterEvent, itemId: asked.itemId, planned: sql<boolean>`(${planningCenterEvent.requestId} is not null or ${onPlan} or ${added} or ${requested})` })
    .from(planningCenterEvent)
    .leftJoin(asked, eq(asked.id, planningCenterEvent.requestId))
    .where(and(gte(planningCenterEvent.onDate, from), sql`${planningCenterEvent.onDate} <= ${to}`))
    .orderBy(asc(planningCenterEvent.onDate), asc(planningCenterEvent.name), asc(planningCenterEvent.id));
  return rows.map((r) => ({ ...r.event, itemId: r.itemId, planned: r.planned }));
}

/** Published events ahead, for saying what something on the plan is for. */
export async function listEventChoices(db: Db | Tx, today: string): Promise<EventChoice[]> {
  return db
    .select({ id: planningCenterEvent.id, name: planningCenterEvent.name, day: planningCenterEvent.onDate })
    .from(planningCenterEvent)
    .where(and(eq(planningCenterEvent.listed, true), gte(planningCenterEvent.onDate, today)))
    .orderBy(asc(planningCenterEvent.onDate), asc(planningCenterEvent.name), asc(planningCenterEvent.id));
}

export async function findEvent(db: Db | Tx, id: string) {
  const [row] = await db.select().from(planningCenterEvent).where(eq(planningCenterEvent.id, id));
  return row ?? null;
}

/** Ties a new request to the event it was started from. The first one asked for keeps it. */
export async function linkEventTx(tx: Tx, id: string, requestId: string) {
  await tx.update(planningCenterEvent).set({ requestId, skippedAt: null }).where(and(eq(planningCenterEvent.id, id), isNull(planningCenterEvent.requestId)));
}

export async function readConnection(db: Db | Tx) {
  const [row] = await db.select().from(planningCenterConnection).where(eq(planningCenterConnection.id, 1));
  return row ?? null;
}

/** Takes the turn to ask Planning Center, when nobody has since `before`. Null: not connected, not wanted yet, or someone else is asking. */
export async function claimCheck(db: Db | Tx, before: Date, now: Date) {
  const [row] = await db
    .update(planningCenterConnection)
    .set({ checkedAt: now })
    .where(and(eq(planningCenterConnection.id, 1), eq(planningCenterConnection.refused, false), or(isNull(planningCenterConnection.checkedAt), lt(planningCenterConnection.checkedAt, before))))
    .returning();
  return row ?? null;
}

export type Happening = { key: string; href: string | null; title: string; day: string; state: "on" | "waiting" | "unplanned" };

/** What the plan and the requests say is happening from `from` to `to`; something added for an event is not one itself. `userId`: only that person's own requests. */
export async function listHappenings(db: Db | Tx, from: string, to: string, userId: string | null): Promise<Happening[]> {
  const items = await db.select({ id: communicationItem.id, title: communicationItem.title, day: communicationItem.eventDate }).from(communicationItem).where(and(isNull(communicationItem.planningCenterEventId), gte(communicationItem.eventDate, from), sql`${communicationItem.eventDate} <= ${to}`));
  const requests = await db
    .select({ id: communicationRequest.id, title: communicationRequest.what, day: communicationRequest.onDate, state: communicationRequest.state })
    .from(communicationRequest)
    .where(and(inArray(communicationRequest.state, ["new", "accepted"]), isNull(communicationRequest.itemId), gte(communicationRequest.onDate, from), sql`${communicationRequest.onDate} <= ${to}`, userId ? eq(communicationRequest.requestedBy, userId) : undefined));
  return [
    ...items.map((i): Happening => ({ key: i.id, href: `/communications/${i.id}`, title: i.title, day: i.day!, state: "on" })),
    ...requests.map((r): Happening => ({ key: r.id, href: `/communications/requests/${r.id}`, title: r.title, day: r.day!, state: r.state === "new" ? "waiting" : "on" })),
  ];
}
