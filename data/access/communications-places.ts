// Changes where and on which days something on the Communications plan goes out.

import { eq } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { isDay } from "@/data/communications/days";
import { DETAIL_MAX, WEEKS_MAX, type ItemPlaceState } from "@/data/communications/model";
import { addDaysTx, addItemPlaceTx, findDate, findItemPlace, isPlanPerson, listItemPlaces, listPlaces, lockItemTx, touchPlaceTx } from "@/data/communications/plan";
import { communicationItemDate, communicationItemPlace } from "@/data/communications/schema";
import { change, changed, DAY_TAKEN, gone, invalid, Refusal, text } from "./communications-rules";
import type { Actor } from "./index";
import { isId } from "@/data/core/ids";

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
    if (before.ownerId !== input.ownerId && !(isId(input.ownerId) && (await isPlanPerson(tx, input.ownerId)))) throw invalid({ ownerId: "Choose who has it." });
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

/** Ready, without leaving a list: one thing in one or more places at once, or none of them. Who has it, its line and its days stay. */
export async function markReady(actor: Actor | null, places: { id: string; version: number }[]) {
  return change(actor, "communication_item.place_ready", async (tx) => {
    if (!Array.isArray(places) || places.length === 0 || places.length > 20) throw gone();
    const items = new Set<string>();
    for (const { id, version } of places) {
      const place = await lockPlaceTx(tx, id);
      items.add(place.itemId);
      if (items.size > 1) throw gone();
      if (place.version !== version) throw changed();
      await touchPlaceTx(tx, id, { state: "ready" });
    }
    return [...items][0]!;
  });
}
