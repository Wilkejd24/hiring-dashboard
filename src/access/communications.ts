import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { NotPermittedError } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { can, communicationsOpenFor, type Permission } from "@/src/identity/permissions";
import { getDb, type Tx } from "@/src/platform/db";
import { mergeDates, missedNotes, planDates } from "@/src/communications/dates";
import { addDays, isDay, weekStart } from "@/src/communications/days";
import { dueOf, type Due } from "@/src/communications/due";
import {
  AUDIENCE_MAX,
  DETAIL_MAX,
  LEVELS,
  NOTES_MAX,
  TIME_MAX,
  TITLE_MAX,
  WEEKS_MAX,
  type ItemInput,
  type ItemPlaceState,
  type Level,
  type PlaceRule,
  type Timing,
} from "@/src/communications/model";
import {
  addDaysTx,
  addItemPlaceTx,
  anyItem,
  applyMergeTx,
  findDate,
  findItemPlace,
  isActivePerson,
  listActivePeople,
  listItemPlaces,
  listPlaces,
  listPlanRows,
  lockItemTx,
  nextDays,
  readItem,
  readOpenTo,
  touchPlaceTx,
  type ItemPlace,
  type ItemRow,
  type PlanRow,
} from "@/src/communications/plan";
import { designStatus, listDesigns, listPlaceDays, openWork, type OpenWork } from "@/src/communications/work";
import type { PlaceDesign } from "@/src/communications/design";
import { communicationItem, communicationItemDate, communicationItemPlace } from "@/src/communications/schema";
import { requestForItem, unseeForItemTx } from "@/src/communications/request-queries";
import { answerTx, lockWaitingTx, requestToAddTx } from "./communication-requests";
import { isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * The communications plan through the data access layer (story 22.1). Reading needs `communications.view`, changing
 * `communications.manage`, and both need the module open to the person (Settings → Communications). A closed module
 * refuses like a missing permission. Notes leave only for people with manage access. Events hold ids and counts only.
 */

export type { ItemPlace, PlanRow };

const VIEW: Permission = "communications.view";
const MANAGE: Permission = "communications.manage";

export const CLOSED = "Communications isn't available.";
export const ITEM_GONE = "This isn't on the plan any more.";
export const CHANGED = "Someone else changed this since you opened it. Reload the page to see it.";
export const DAY_TAKEN = "It is already there that day.";

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

/** Who the module is open to. The menu and pages follow it, so it needs no permission and records nothing. */
export async function getCommunicationsOpenTo() {
  return readOpenTo(getDb());
}

export async function assertOpenTx(tx: Tx, actor: UserActor) {
  if (!communicationsOpenFor(await readOpenTo(tx), actor)) throw new NotPermittedError("module_closed", CLOSED);
}

export type Plan = {
  today: string;
  /** Monday of each week shown. */
  weeks: string[];
  places: PlaceRule[];
  rows: (PlanRow & { due: Due; design: PlaceDesign | null; mine: boolean })[];
  /** Things with something late, anywhere on the plan: a place or a design step. */
  late: number;
  /** For the lead: how many days each place already has, by week, from this week on. */
  counts: Record<string, number>;
  /** For the lead: the days each place on an item already has, from this week on. */
  taken: Record<string, string[]>;
  canManage: boolean;
  empty: boolean;
};

/** Where the design of each place on these items is, by the place on the item. */
async function designByPlace(tx: Tx, itemIds: string[], today: string): Promise<Map<string, PlaceDesign>> {
  const designs = await listDesigns(tx, itemIds);
  const days = await listPlaceDays(tx, [...designs.keys()]);
  const found = new Map<string, PlaceDesign>();
  for (const [itemId, design] of designs) {
    const status = designStatus(design, days.get(itemId) ?? [], today);
    for (const piece of status?.pieces ?? []) found.set(piece.id, { state: status!.state, late: status!.late });
  }
  return found;
}

/** `count` weeks from the week of `from` (today's when left out), for This week (one) and Calendar (several). */
export async function getPlan(actor: Actor | null, from?: string, count = 1, now: Date = new Date()): Promise<Plan> {
  return withAccess<Plan>(
    actor,
    { permission: VIEW, action: "communication_plan.viewed", record: { type: "communication_plan" }, details: (r) => ({ count: r.rows.length }) },
    async (tx, a) => {
      await assertOpenTx(tx, a);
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
      return { today, weeks, places, rows, late: (await openWork(tx, today)).lateItems, counts, taken, canManage, empty: found.length === 0 && !(await anyItem(tx)) };
    },
  );
}

export type ItemView = {
  today: string;
  item: Omit<ItemRow, "notes" | "createdBy" | "datedOn" | "planningCenterEventId" | "createdAt" | "updatedAt"> & { owner: string; notes: string | null };
  places: PlaceRule[];
  itemPlaces: ItemPlace[];
  /** Where the design of each place on the item is, by the place's id on the item. */
  designs: Record<string, PlaceDesign>;
  /** For the lead: who may be given something, and what no longer fitted when the days were filled in. */
  people: { id: string; name: string }[];
  missed: string[];
  canManage: boolean;
  /** Who asked for it (story 22.3): told to them, and to people with manage access. */
  askedBy: { name: string; mine: boolean } | null;
};

const timingOf = (item: Pick<ItemRow, "eventDate" | "ongoingStart" | "ongoingWeeks">): Timing =>
  item.eventDate ? { kind: "event", date: item.eventDate } : { kind: "ongoing", start: item.ongoingStart!, weeks: item.ongoingWeeks! };

/** One item, or null when there is none with this id. */
export async function getItem(actor: Actor | null, id: string, now: Date = new Date()): Promise<ItemView | null> {
  return withAccess<ItemView | null>(actor, { permission: VIEW, action: "communication_item.viewed", record: { type: "communication_item", id } }, async (tx, a) => {
    await assertOpenTx(tx, a);
    if (!isId(id)) return null;
    const row = await readItem(tx, id);
    if (!row) return null;
    const canManage = can(a, MANAGE);
    const places = await listPlaces(tx);
    const people = await listActivePeople(tx);
    const itemPlaces = await listItemPlaces(tx, id);
    const owner = people.find((p) => p.id === row.ownerId)?.name ?? itemPlaces.find((p) => p.ownerId === row.ownerId)?.owner ?? "Someone who has left";
    const { id: itemId, title, audience, level, eventDate, eventTime, ongoingStart, ongoingWeeks, ownerId, version, notes, datedOn } = row;
    const item = { id: itemId, title, audience, level, eventDate, eventTime, ongoingStart, ongoingWeeks, ownerId, version };
    const request = await requestForItem(tx, id);
    const mine = request?.requestedBy === a.userId;
    return {
      today: churchDate(now),
      designs: Object.fromEntries(await designByPlace(tx, [id], churchDate(now))),
      item: { ...item, owner, notes: canManage ? notes : null },
      places,
      itemPlaces,
      people: canManage ? people : [],
      missed: canManage ? missedNotes(places, planDates(places, timingOf(row), row.level as Level, datedOn)) : [],
      canManage,
      askedBy: request && (canManage || mine) ? { name: request.asker, mine } : null,
    };
  });
}

export type AddForm = {
  today: string;
  me: string;
  people: { id: string; name: string }[];
  places: PlaceRule[];
  /** The request Add was opened from (story 22.3); null without one, or when it is no longer waiting. */
  request: Awaited<ReturnType<typeof requestToAddTx>>;
};

/** What the Add screen needs. */
export async function getAddForm(actor: Actor | null, now: Date = new Date(), requestId: string | null = null): Promise<AddForm> {
  return withAccess<AddForm>(actor, { permission: MANAGE, action: "communication_item.add_opened", record: { type: "communication_item" } }, async (tx, a) => {
    await assertOpenTx(tx, a);
    const request = requestId === null ? null : await requestToAddTx(tx, requestId);
    return { today: churchDate(now), me: a.userId, people: await listActivePeople(tx), places: await listPlaces(tx), request };
  });
}

export class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const gone = () => new Refusal("not_found", ITEM_GONE);
export const changed = () => new Refusal("conflict", CHANGED);
export const invalid = (fields: Record<string, string>) => new Refusal("invalid_input", "Check the highlighted fields.", fields);

/** One recorded change to the plan. `run` throws Refusal to leave everything as it was. */
export async function change(actor: Actor | null, action: string, run: (tx: Tx, actor: UserActor) => Promise<string>): Promise<ActionResult<{ id: string }>> {
  try {
    return ok(
      await withAccess<{ id: string }>(actor, { permission: MANAGE, action, record: { type: "communication_item", id: (r) => r.id } }, async (tx, a) => {
        await assertOpenTx(tx, a);
        return { id: await run(tx, a) };
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

type Clean = {
  title: string;
  level: Level;
  eventDate: string | null;
  eventTime: string | null;
  ongoingStart: string | null;
  ongoingWeeks: number | null;
  ownerId: string;
  audience: string;
  notes: string;
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** `keep`: the day an item being edited already has, which may be past. */
async function cleanItem(tx: Tx, input: ItemInput, today: string, keep: string | null): Promise<Clean> {
  const problems: Record<string, string> = {};
  const title = text(input?.title);
  if (!title || title.length > TITLE_MAX) problems.title = `Say what it is, in up to ${TITLE_MAX} characters.`;
  const level = LEVELS.find((l) => l === Number(input?.level));
  if (!level) problems.level = "Choose a level.";
  const ongoing = input?.when === "ongoing";
  const day = text(ongoing ? input?.startDate : input?.eventDate);
  if (!isDay(day) || day.slice(0, 4) < "2020" || day > addDays(today, 3 * 365)) problems[ongoing ? "startDate" : "eventDate"] = "Choose a date.";
  else if (day < today && day !== keep) problems[ongoing ? "startDate" : "eventDate"] = "Choose today or a later day.";
  const weeks = Number(text(input?.weeks));
  if (ongoing && !(Number.isInteger(weeks) && weeks >= 1 && weeks <= WEEKS_MAX)) problems.weeks = `Enter 1 to ${WEEKS_MAX} weeks.`;
  const eventTime = ongoing ? "" : text(input?.eventTime);
  if (eventTime.length > TIME_MAX) problems.eventTime = `Keep the time under ${TIME_MAX} characters.`;
  const audience = text(input?.audience);
  if (audience.length > AUDIENCE_MAX) problems.audience = `Keep this under ${AUDIENCE_MAX} characters.`;
  const notes = text(input?.notes);
  if (notes.length > NOTES_MAX) problems.notes = `Keep the notes under ${NOTES_MAX} characters.`;
  const ownerId = text(input?.ownerId);
  if (!isId(ownerId) || !(await isActivePerson(tx, ownerId))) problems.ownerId = "Choose who has it.";
  if (Object.keys(problems).length > 0) throw invalid(problems);
  return {
    title,
    level: level!,
    eventDate: ongoing ? null : day,
    eventTime: eventTime || null,
    ongoingStart: ongoing ? day : null,
    ongoingWeeks: ongoing ? weeks : null,
    ownerId,
    audience,
    notes,
  };
}

/**
 * Adds an item with the places and days its level and date give. From a request (story 22.3), the request is answered
 * in the same change, so two people cannot both put it on the plan.
 */
export async function addItem(actor: Actor | null, input: ItemInput, now: Date = new Date(), from: { id: string; stamp: string } | null = null) {
  return change(actor, "communication_item.added", async (tx, a) => {
    const request = from ? await lockWaitingTx(tx, from.id, from.stamp) : null;
    const today = churchDate(now);
    const clean = await cleanItem(tx, input, today, null);
    const id = uuidv7();
    await tx.insert(communicationItem).values({ id, ...clean, createdBy: a.userId, datedOn: today });
    const planned = planDates(await listPlaces(tx), timingOf(clean), clean.level, today);
    for (const p of planned) {
      if (p.days.length > 0) await addItemPlaceTx(tx, id, p.placeId, clean.ownerId, p.days.map((day) => ({ day, byHand: false })));
    }
    if (request) await answerTx(tx, request, a, { state: "accepted", itemId: id });
    return id;
  });
}

/** `moveDays`: fill the days again for a changed date or level. Days set by hand stay. */
export async function updateItem(actor: Actor | null, id: string, input: ItemInput, options: { version: number; moveDays: boolean }, now: Date = new Date()) {
  return change(actor, "communication_item.changed", async (tx) => {
    const today = churchDate(now);
    const item = isId(id) ? await lockItemTx(tx, id) : null;
    if (!item) throw gone();
    if (item.version !== options?.version) throw changed();
    const clean = await cleanItem(tx, input, today, item.eventDate ?? item.ongoingStart);
    const move = options.moveDays === true;
    await tx
      .update(communicationItem)
      .set({ ...clean, ...(move ? { datedOn: today } : {}), version: item.version + 1, updatedAt: new Date() })
      .where(eq(communicationItem.id, id));
    if (move) {
      const before = await listItemPlaces(tx, id);
      const planned = planDates(await listPlaces(tx), timingOf(clean), clean.level, today);
      // A day with no weekday (print) was chosen by a person, so it is by hand and stays.
      await applyMergeTx(tx, { id, ownerId: clean.ownerId }, before, mergeDates(before, planned));
    }
    return id;
  });
}

export async function deleteItem(actor: Actor | null, id: string, version: number) {
  return change(actor, "communication_item.deleted", async (tx, a) => {
    const item = isId(id) ? await lockItemTx(tx, id) : null;
    if (!item) throw gone();
    if (item.version !== version) throw changed();
    await unseeForItemTx(tx, id, a.userId);
    await tx.delete(communicationItem).where(eq(communicationItem.id, id));
    return id;
  });
}

/** Adds a place to an item by hand, on one day. */
export async function addPlace(actor: Actor | null, itemId: string, input: { placeId: string; day: string }) {
  return change(actor, "communication_item.place_added", async (tx) => {
    const item = isId(itemId) ? await lockItemTx(tx, itemId) : null;
    if (!item) throw gone();
    const place = (await listPlaces(tx)).find((p) => p.id === input?.placeId && p.inUse);
    if (!place) throw invalid({ placeId: "Choose a place." });
    if (!isDay(input.day)) throw invalid({ day: "Choose a day." });
    if ((await listItemPlaces(tx, itemId)).some((p) => p.placeId === place.id)) throw invalid({ placeId: "It is already going there." });
    await addItemPlaceTx(tx, itemId, place.id, item.ownerId, [{ day: input.day, byHand: true }]);
    return itemId;
  });
}

export type PlaceChange = { version: number; ownerId: string; state: ItemPlaceState; detail: string; days: string[] };

async function lockPlaceTx(tx: Tx, itemPlaceId: string) {
  const found = isId(itemPlaceId) ? await findItemPlace(tx, itemPlaceId) : null;
  if (!found || !(await lockItemTx(tx, found.itemId))) throw gone();
  // Read again now that it is our turn.
  const place = await findItemPlace(tx, itemPlaceId);
  if (!place) throw gone();
  return place;
}

/** Who has a place, whether it is ready, its line and its days. A day added here counts as set by hand. */
export async function changePlace(actor: Actor | null, itemPlaceId: string, input: PlaceChange) {
  return change(actor, "communication_item.place_changed", async (tx) => {
    const place = await lockPlaceTx(tx, itemPlaceId);
    if (place.version !== input?.version) throw changed();
    if (input.state !== "to_do" && input.state !== "ready") throw invalid({ state: "Choose to do or ready." });
    const detail = text(input.detail);
    if (detail.length > DETAIL_MAX) throw invalid({ detail: `Keep this under ${DETAIL_MAX} characters.` });
    if (!Array.isArray(input.days) || input.days.length === 0 || input.days.length > WEEKS_MAX || !input.days.every(isDay)) throw invalid({ days: "Keep at least one day, or remove the place." });
    const before = (await listItemPlaces(tx, place.itemId)).find((p) => p.id === itemPlaceId)!;
    if (before.ownerId !== input.ownerId && !(isId(input.ownerId) && (await isActivePerson(tx, input.ownerId)))) throw invalid({ ownerId: "Choose who has it." });
    const wanted = new Set(input.days);
    for (const d of before.days) if (!wanted.has(d.day)) await tx.delete(communicationItemDate).where(eq(communicationItemDate.id, d.id));
    await addDaysTx(
      tx,
      itemPlaceId,
      [...wanted].filter((day) => !before.days.some((d) => d.day === day)).map((day) => ({ day, byHand: true })),
    );
    await touchPlaceTx(tx, itemPlaceId, { ownerId: input.ownerId, state: input.state, detail });
    return place.itemId;
  });
}

export async function removePlace(actor: Actor | null, itemPlaceId: string) {
  return change(actor, "communication_item.place_removed", async (tx) => {
    const place = await lockPlaceTx(tx, itemPlaceId);
    await tx.delete(communicationItemPlace).where(eq(communicationItemPlace.id, itemPlaceId));
    return place.itemId;
  });
}

/** The day as the person saw it, so a change made meanwhile is not moved again. */
async function lockDateTx(tx: Tx, dateId: string, from: string) {
  const found = isId(dateId) ? await findDate(tx, dateId) : null;
  if (!found || !(await lockItemTx(tx, found.itemId))) throw changed();
  const now = await findDate(tx, dateId);
  if (!now || now.day !== from) throw changed();
  return now;
}

/** Over a place's spots: a person moves one to another week. */
export async function moveDay(actor: Actor | null, dateId: string, from: string, to: string) {
  return change(actor, "communication_item.day_moved", async (tx) => {
    const date = await lockDateTx(tx, dateId, from);
    if (!isDay(to)) throw invalid({ day: "Choose a day." });
    const place = (await listItemPlaces(tx, date.itemId)).find((p) => p.id === date.itemPlaceId)!;
    if (place.days.some((d) => d.day === to)) throw new Refusal("invalid_input", DAY_TAKEN);
    await tx.update(communicationItemDate).set({ day: to, byHand: true }).where(eq(communicationItemDate.id, dateId));
    await touchPlaceTx(tx, date.itemPlaceId);
    return date.itemId;
  });
}

/** Takes one day off; a place left with none goes too. */
export async function takeOff(actor: Actor | null, dateId: string, from: string) {
  return change(actor, "communication_item.day_removed", async (tx) => {
    const date = await lockDateTx(tx, dateId, from);
    await tx.delete(communicationItemDate).where(eq(communicationItemDate.id, dateId));
    const place = (await listItemPlaces(tx, date.itemId)).find((p) => p.id === date.itemPlaceId)!;
    if (place.days.length === 0) await tx.delete(communicationItemPlace).where(eq(communicationItemPlace.id, place.id));
    else await touchPlaceTx(tx, place.id);
    return date.itemId;
  });
}

/** Ready, without leaving a list: who has it, its line and its days stay. */
export async function markReady(actor: Actor | null, itemPlaceId: string, version: number) {
  return change(actor, "communication_item.place_ready", async (tx) => {
    const place = await lockPlaceTx(tx, itemPlaceId);
    if (place.version !== version) throw changed();
    await touchPlaceTx(tx, itemPlaceId, { state: "ready" });
    return place.itemId;
  });
}

export type ToDo = OpenWork & { today: string; me: string };

/** Story 22.2: what is not ready, for the people who change the plan. */
export async function getToDo(actor: Actor | null, now: Date = new Date()): Promise<ToDo> {
  return withAccess<ToDo>(actor, { permission: MANAGE, action: "communication_plan.to_do_viewed", record: { type: "communication_plan" }, details: (r) => ({ count: r.places.length + r.design.length }) }, async (tx, a) => {
    await assertOpenTx(tx, a);
    const today = churchDate(now);
    return { today, me: a.userId, ...(await openWork(tx, today)) };
  });
}
