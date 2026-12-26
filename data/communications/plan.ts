import { readDeadlines, type Deadlines } from "./deadlines";
import { and, asc, countDistinct, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import { whoCan } from "@/data/identity/who-can";
import type { Db, Tx } from "@/data/platform/db";
import type { ItemPlaceState, Level, PlaceIcon, PlaceRule } from "./model";
import type { Merge } from "./dates";
import { communicationItem, communicationItemDate, communicationItemPlace, communicationLevel, communicationPlace, communicationSettings } from "./schema";

/**
 * Reading and writing the plan. No permission is checked here: callers reach these through
 * `data/access/communications*.ts`. Changes to an item take its row lock first, so two people take turns.
 */

/** The design team's own form, "" until someone sets it. */
export async function readDesignUrl(db: Db | Tx): Promise<string> {
  const [row] = await db.select({ url: communicationSettings.designUrl }).from(communicationSettings).where(eq(communicationSettings.id, 1));
  return row?.url ?? "";
}

export async function readChurchDeadlines(db: Db | Tx): Promise<Deadlines> {
  const [row] = await db.select({ deadlines: communicationSettings.deadlines }).from(communicationSettings).where(eq(communicationSettings.id, 1));
  return readDeadlines(row?.deadlines);
}

export async function saveSettingTx(tx: Tx, change: { designUrl: string } | { deadlines: Deadlines }, updatedBy: string) {
  const set = { ...change, updatedBy, updatedAt: new Date() };
  await tx
    .insert(communicationSettings)
    .values({ id: 1, ...set })
    .onConflictDoUpdate({ target: communicationSettings.id, set });
}

/** Every place in its order, with the weeks each level uses it. */
export async function listPlaces(db: Db | Tx): Promise<PlaceRule[]> {
  const places = await db.select().from(communicationPlace).orderBy(asc(communicationPlace.position), asc(communicationPlace.id));
  const levels = await db.select().from(communicationLevel);
  return places.map((p) => ({
    id: p.id,
    name: p.name,
    columnName: p.columnName,
    icon: p.icon as PlaceIcon,
    weekday: p.weekday,
    spots: p.spots,
    position: p.position,
    inUse: p.inUse,
    firstOnly: p.firstOnly,
    insteadOf: p.insteadOf,
    weeks: Object.fromEntries(levels.filter((l) => l.placeId === p.id).map((l) => [l.level as Level, l.weeks])),
  }));
}

const people = (db: Db | Tx, which?: SQL) => db.select({ id: user.id, name: user.name }).from(user).where(and(eq(user.active, true), which)).orderBy(asc(user.name), asc(user.id));

/** Everyone active: who may be given a job, or have asked for something. */
export const listActivePeople = (db: Db | Tx) => people(db);
export const isActivePerson = async (tx: Tx, id: string) => (await people(tx, eq(user.id, id))).length > 0;
export const activeName = async (tx: Tx, id: string) => (await people(tx, eq(user.id, id)))[0]?.name;

/** Who may have something on the plan: they need to see it (story 19.22). */
export const listPlanPeople = (db: Db | Tx) => people(db, whoCan("communications.view"));
export const isPlanPerson = async (tx: Tx, id: string) => (await people(tx, and(eq(user.id, id), whoCan("communications.view")))).length > 0;

/** One day of one item in one place, with everything a list draws. */
export type PlanRow = {
  dateId: string;
  day: string;
  itemId: string;
  title: string;
  eventDate: string | null;
  itemOwnerId: string;
  itemPlaceId: string;
  placeId: string;
  ownerId: string;
  owner: string;
  state: ItemPlaceState;
  detail: string;
  version: number;
};

/** Every day on the plan from `from` to `to`, oldest item first within a day. */
export async function listPlanRows(db: Db | Tx, from: string, to: string | null): Promise<PlanRow[]> {
  const rows = await db
    .select({
      dateId: communicationItemDate.id,
      day: communicationItemDate.day,
      itemId: communicationItem.id,
      title: communicationItem.title,
      eventDate: communicationItem.eventDate,
      itemOwnerId: communicationItem.ownerId,
      itemPlaceId: communicationItemPlace.id,
      placeId: communicationItemPlace.placeId,
      ownerId: communicationItemPlace.ownerId,
      owner: user.name,
      state: communicationItemPlace.state,
      detail: communicationItemPlace.detail,
      version: communicationItemPlace.version,
    })
    .from(communicationItemDate)
    .innerJoin(communicationItemPlace, eq(communicationItemPlace.id, communicationItemDate.itemPlaceId))
    .innerJoin(communicationItem, eq(communicationItem.id, communicationItemPlace.itemId))
    .innerJoin(user, eq(user.id, communicationItemPlace.ownerId))
    .where(and(gte(communicationItemDate.day, from), to ? lte(communicationItemDate.day, to) : undefined))
    .orderBy(asc(communicationItemDate.day), asc(communicationItem.createdAt), asc(communicationItem.id));
  return rows as PlanRow[];
}

/** The next day still ahead of each of these places on an item; a place whose days have all passed is not in the map. */
export async function nextDays(db: Db | Tx, itemPlaceIds: string[], today: string): Promise<Map<string, string>> {
  if (itemPlaceIds.length === 0) return new Map();
  const rows = await db
    .select({ id: communicationItemDate.itemPlaceId, day: sql<string>`min(${communicationItemDate.day})::text` })
    .from(communicationItemDate)
    .where(and(inArray(communicationItemDate.itemPlaceId, itemPlaceIds), gte(communicationItemDate.day, today)))
    .groupBy(communicationItemDate.itemPlaceId);
  return new Map(rows.map((r) => [r.id, r.day]));
}

/** How many things ahead on the plan this person has, as a whole or in one place. */
export async function planItemsAheadOf(db: Db | Tx, userId: string, today: string): Promise<number> {
  const [row] = await db
    .select({ n: countDistinct(communicationItem.id) })
    .from(communicationItem)
    .innerJoin(communicationItemPlace, eq(communicationItemPlace.itemId, communicationItem.id))
    .innerJoin(communicationItemDate, eq(communicationItemDate.itemPlaceId, communicationItemPlace.id))
    .where(and(gte(communicationItemDate.day, today), or(eq(communicationItem.ownerId, userId), eq(communicationItemPlace.ownerId, userId))));
  return row!.n;
}

export async function anyItem(db: Db | Tx): Promise<boolean> {
  const rows = await db.select({ id: communicationItem.id }).from(communicationItem).limit(1);
  return rows.length > 0;
}

export type ItemRow = typeof communicationItem.$inferSelect;

export async function readItem(db: Db | Tx, id: string): Promise<ItemRow | null> {
  const [row] = await db.select().from(communicationItem).where(eq(communicationItem.id, id));
  return row ?? null;
}

export async function lockItemTx(tx: Tx, id: string): Promise<ItemRow | null> {
  const [row] = await tx.select().from(communicationItem).where(eq(communicationItem.id, id)).for("update");
  return row ?? null;
}

export type ItemPlace = {
  id: string;
  placeId: string;
  ownerId: string;
  owner: string;
  state: ItemPlaceState;
  detail: string;
  version: number;
  days: { id: string; day: string; byHand: boolean }[];
};

export async function listItemPlaces(db: Db | Tx, itemId: string): Promise<ItemPlace[]> {
  const places = await db
    .select({
      id: communicationItemPlace.id,
      placeId: communicationItemPlace.placeId,
      ownerId: communicationItemPlace.ownerId,
      owner: user.name,
      state: communicationItemPlace.state,
      detail: communicationItemPlace.detail,
      version: communicationItemPlace.version,
    })
    .from(communicationItemPlace)
    .innerJoin(user, eq(user.id, communicationItemPlace.ownerId))
    .innerJoin(communicationPlace, eq(communicationPlace.id, communicationItemPlace.placeId))
    .where(eq(communicationItemPlace.itemId, itemId))
    .orderBy(asc(communicationPlace.position), asc(communicationItemPlace.id));
  if (places.length === 0) return [];
  const days = await db
    .select()
    .from(communicationItemDate)
    .where(
      inArray(
        communicationItemDate.itemPlaceId,
        places.map((p) => p.id),
      ),
    )
    .orderBy(asc(communicationItemDate.day));
  return places.map((p) => ({
    id: p.id,
    placeId: p.placeId,
    ownerId: p.ownerId,
    owner: p.owner,
    detail: p.detail,
    version: p.version,
    state: p.state as ItemPlaceState,
    days: days.filter((d) => d.itemPlaceId === p.id).map((d) => ({ id: d.id, day: d.day, byHand: d.byHand })),
  }));
}

export async function addItemPlaceTx(tx: Tx, itemId: string, placeId: string, ownerId: string, days: { day: string; byHand: boolean }[]) {
  const id = uuidv7();
  await tx.insert(communicationItemPlace).values({ id, itemId, placeId, ownerId });
  await addDaysTx(tx, id, days);
  return id;
}

export async function addDaysTx(tx: Tx, itemPlaceId: string, days: { day: string; byHand: boolean }[]) {
  if (days.length === 0) return;
  await tx.insert(communicationItemDate).values(days.map((d) => ({ id: uuidv7(), itemPlaceId, ...d })));
}

/** Makes the item's places match the merged days. Who has a place and whether it is ready stay. */
export async function applyMergeTx(tx: Tx, item: { id: string; ownerId: string }, before: ItemPlace[], merge: Merge) {
  for (const place of before) {
    const next = merge.places.find((p) => p.placeId === place.placeId);
    if (!next) {
      await tx.delete(communicationItemPlace).where(eq(communicationItemPlace.id, place.id));
      continue;
    }
    await tx.delete(communicationItemDate).where(eq(communicationItemDate.itemPlaceId, place.id));
    await addDaysTx(tx, place.id, next.days);
    await touchPlaceTx(tx, place.id);
  }
  for (const next of merge.places) {
    if (!before.some((p) => p.placeId === next.placeId)) await addItemPlaceTx(tx, item.id, next.placeId, item.ownerId, next.days);
  }
}

export async function touchPlaceTx(tx: Tx, itemPlaceId: string, patch: { ownerId?: string; state?: ItemPlaceState; detail?: string } = {}) {
  await tx
    .update(communicationItemPlace)
    .set({ ...patch, version: sql`${communicationItemPlace.version} + 1`, updatedAt: new Date() })
    .where(eq(communicationItemPlace.id, itemPlaceId));
}

/** The item and place a day, or a place on an item, belongs to. */
export async function findDate(db: Db | Tx, dateId: string) {
  const [row] = await db
    .select({ day: communicationItemDate.day, itemPlaceId: communicationItemPlace.id, itemId: communicationItemPlace.itemId })
    .from(communicationItemDate)
    .innerJoin(communicationItemPlace, eq(communicationItemPlace.id, communicationItemDate.itemPlaceId))
    .where(eq(communicationItemDate.id, dateId));
  return row ?? null;
}

export async function findItemPlace(db: Db | Tx, itemPlaceId: string) {
  const [row] = await db
    .select({ itemId: communicationItemPlace.itemId, placeId: communicationItemPlace.placeId, version: communicationItemPlace.version })
    .from(communicationItemPlace)
    .where(eq(communicationItemPlace.id, itemPlaceId));
  return row ?? null;
}
