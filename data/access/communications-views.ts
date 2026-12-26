// Reads the Communications plan for its screens: the weeks, one item, the Add form and To do.

import { churchDate } from "@/data/core/church-date";
import { can } from "@/data/identity/permissions";
import { missedNotes, planDates } from "@/data/communications/dates";
import { addDays, isDay, weekStart } from "@/data/communications/days";
import { dueOf, type Due } from "@/data/communications/due";
import type { EventChoice, Level, PlaceRule } from "@/data/communications/model";
import {
  anyItem,
  activeName,
  listPlanPeople,
  listItemPlaces,
  listPlaces,
  listPlanRows,
  nextDays,
  readItem,
  type ItemPlace,
  type ItemRow,
  type PlanRow,
} from "@/data/communications/plan";
import { designByPlace, openWork, type OpenWork, type PlaceJob } from "@/data/communications/work";
import { findEvent, listEventChoices } from "@/data/communications/planning-center";
import type { PlaceDesign } from "@/data/communications/design";
import { requestForItem } from "@/data/communications/request-queries";
import { assertOpen, MANAGE, VIEW } from "./communications-rules";
import { timingOf } from "./communications-item-input";
import { withAccess, type Actor } from "./index";
import { isId } from "@/data/core/ids";

export type { ItemPlace, PlanRow };

export type Plan = {
  today: string;
  /** Monday of each week shown. */
  weeks: string[];
  places: PlaceRule[];
  rows: (PlanRow & { due: Due; design: PlaceDesign | null; mine: boolean })[];
  /** Things with something late, anywhere on the plan: a place or a design step. */
  late: number;
  /** For the lead: places not ready though all their days have passed, however long ago. */
  overdue: PlaceJob[];
  /** For the lead: how many days each place already has, by week, from this week on. */
  counts: Record<string, number>;
  /** For the lead: the days each place on an item already has, from this week on. */
  taken: Record<string, string[]>;
  /** For the lead: the events ahead something can be added for. */
  eventChoices: EventChoice[];
  canManage: boolean;
  empty: boolean;
};

/** `count` weeks from the week of `from` (today's when left out), for This week (one) and Calendar (several). */
/** `onAllowed` runs once the access check has passed, for whoever reads beside this (the calendar, story 19.12). */
export async function getPlan(actor: Actor | null, from?: string, count = 1, now: Date = new Date(), onAllowed?: () => void): Promise<Plan> {
  return withAccess<Plan>(
    actor,
    { permission: VIEW, action: "communication_plan.viewed", record: { type: "communication_plan" }, details: (r) => ({ count: r.rows.length }) },
    async (tx, a) => {
      assertOpen(a);
      onAllowed?.();
      const today = churchDate(now);
      const first = weekStart(isDay(from) ? from : today);
      const weeks = Array.from({ length: count }, (_, i) => addDays(first, 7 * i));
      const canManage = can(a, MANAGE);
      const places = await listPlaces(tx);
      const found = await listPlanRows(tx, first, addDays(first, 7 * count - 1));
      const next = await nextDays(tx, [...new Set(found.map((r) => r.itemPlaceId))], today);
      const designs = await designByPlace(tx, [...new Set(found.map((r) => r.itemId))], today);
      const rows = found.map((r) => ({
        ...r,
        due: dueOf(next.get(r.itemPlaceId) ?? null, today),
        design: designs.get(r.itemPlaceId) ?? null,
        mine: r.ownerId === a.userId || r.itemOwnerId === a.userId,
      }));
      const counts: Record<string, number> = {};
      const taken: Record<string, string[]> = {};
      if (canManage) {
        for (const r of await listPlanRows(tx, weekStart(today), null)) {
          const key = `${r.placeId}:${weekStart(r.day)}`;
          counts[key] = (counts[key] ?? 0) + 1;
          (taken[r.itemPlaceId] ??= []).push(r.day);
        }
      }
      const work = await openWork(tx, today);
      return { today, weeks, places, rows, late: work.late, overdue: canManage ? work.places.filter((p) => p.due.kind === "late") : [], counts, taken, eventChoices: canManage ? await listEventChoices(tx, today) : [], canManage, empty: found.length === 0 && !(await anyItem(tx)) };
    },
  );
}

export type ItemView = {
  today: string;
  item: Omit<ItemRow, "notes" | "createdBy" | "datedOn" | "planningCenterEventId" | "createdAt" | "updatedAt"> & { owner: string; notes: string | null };
  /** The event it was added for. */
  event: EventChoice | null;
  /** For the lead, on something added straight to the plan: what it could be for. */
  eventChoices: EventChoice[];
  places: PlaceRule[];
  itemPlaces: ItemPlace[];
  /** Where the design of each place on the item is, by the place's id on the item. */
  designs: Record<string, PlaceDesign>;
  /** For the lead: who may be given something, and what no longer fitted when the days were filled in. */
  people: { id: string; name: string }[];
  missed: string[];
  canManage: boolean;
  /** Who asked for it (story 22.3): told to them, and to people with manage access. */
  askedBy: { name: string; mine: boolean; requestId: string } | null;
};

/** One item, or null when there is none with this id. */
export async function getItem(actor: Actor | null, id: string, now: Date = new Date()): Promise<ItemView | null> {
  return withAccess<ItemView | null>(actor, { permission: VIEW, action: "communication_item.viewed", record: { type: "communication_item", id } }, async (tx, a) => {
    assertOpen(a);
    if (!isId(id)) return null;
    const row = await readItem(tx, id);
    if (!row) return null;
    const canManage = can(a, MANAGE);
    const places = await listPlaces(tx);
    const people = await listPlanPeople(tx);
    const itemPlaces = await listItemPlaces(tx, id);
    const owner = (await activeName(tx, row.ownerId)) ?? itemPlaces.find((p) => p.ownerId === row.ownerId)?.owner ?? "Someone who has left";
    const { id: itemId, title, audience, level, eventDate, eventTime, ongoingStart, ongoingWeeks, ownerId, version, notes, datedOn } = row;
    const item = { id: itemId, title, audience, level, eventDate, eventTime, ongoingStart, ongoingWeeks, ownerId, version };
    const request = await requestForItem(tx, id);
    const event = row.planningCenterEventId ? await findEvent(tx, row.planningCenterEventId) : null;
    // Added straight to the plan: there is no level that filled its days in.
    const direct = row.level === null;
    const mine = request?.requestedBy === a.userId;
    return {
      today: churchDate(now),
      designs: Object.fromEntries(await designByPlace(tx, [id], churchDate(now))),
      item: { ...item, owner, notes: canManage ? notes : null },
      places,
      itemPlaces,
      event: event ? { id: event.id, name: event.name, day: event.onDate } : null,
      eventChoices: canManage && direct ? await listEventChoices(tx, churchDate(now)) : [],
      people: canManage ? people : [],
      missed: canManage && !direct ? missedNotes(places, planDates(places, timingOf(row), row.level as Level, datedOn)) : [],
      canManage,
      askedBy: request && (canManage || mine) ? { name: request.asker, mine, requestId: request.id } : null,
    };
  });
}

export type AddForm = {
  today: string;
  me: string;
  people: { id: string; name: string }[];
  places: PlaceRule[];
};

/** What the Add screen needs. */
export async function getAddForm(actor: Actor | null, now: Date = new Date()): Promise<AddForm> {
  return withAccess<AddForm>(actor, { permission: MANAGE, action: "communication_item.add_opened", record: { type: "communication_item" } }, async (tx, a) => {
    assertOpen(a);
    return { today: churchDate(now), me: a.userId, people: await listPlanPeople(tx), places: await listPlaces(tx) };
  });
}

export type ToDo = OpenWork & { today: string; me: string };

/** Story 22.2: what is not ready, for the people who change the plan. */
export async function getToDo(actor: Actor | null, now: Date = new Date()): Promise<ToDo> {
  return withAccess<ToDo>(actor, { permission: MANAGE, action: "communication_plan.to_do_viewed", record: { type: "communication_plan" }, details: (r) => ({ count: r.places.length }) }, async (tx, a) => {
    assertOpen(a);
    const today = churchDate(now);
    return { today, me: a.userId, ...(await openWork(tx, today)) };
  });
}
