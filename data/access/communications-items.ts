// Adds, changes and deletes the things on the Communications plan.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { mergeDates, planDates } from "@/data/communications/dates";
import { addDays, isDay } from "@/data/communications/days";
import { WEEKS_MAX, type AddInput, type ItemInput, type PlaceRule } from "@/data/communications/model";
import { addItemPlaceTx, applyMergeTx, isPlanPerson, listItemPlaces, listPlaces, lockItemTx } from "@/data/communications/plan";
import { unseeForItemTx } from "@/data/communications/request-queries";
import { communicationItem } from "@/data/communications/schema";
import { change, changed, gone, invalid, text } from "./communications-rules";
import { cleanDirect, cleanItem, timingOf, type Clean } from "./communications-item-input";
import type { Actor, UserActor } from "./index";
import { isId } from "@/data/core/ids";

/** Story 22.11: puts something straight on the plan, on the days a person chose. No request, no level, nobody to ask. */
export async function addToPlan(actor: Actor | null, input: AddInput, now: Date = new Date()) {
  return change(actor, "communication_item.added_directly", async (tx, a) => {
    const today = churchDate(now);
    const { clean, problems } = await cleanDirect(tx, input, null);
    const known = (await listPlaces(tx)).filter((p) => p.inUse);
    const given = Array.isArray(input?.places) ? input.places : [];
    const ids = given.map((p) => p?.placeId);
    if (given.length === 0 || new Set(ids).size !== ids.length || !ids.every((id) => known.some((p) => p.id === id))) problems.places = "Choose where it goes.";
    else {
      for (const p of given) {
        const days = Array.isArray(p.days) ? p.days : [];
        if (days.length === 0 || days.length > WEEKS_MAX || !days.every((d) => isDay(d) && d >= today && d <= addDays(today, 3 * 365))) problems[p.placeId] = "Choose today or a later day.";
        else if (new Set(days).size !== days.length) problems[p.placeId] = "The same day is there twice.";
      }
    }
    if (Object.keys(problems).length > 0) throw invalid(problems);
    const id = uuidv7();
    await tx.insert(communicationItem).values({ id, ...clean, level: null, ownerId: a.userId, createdBy: a.userId, datedOn: today });
    for (const p of given) await addItemPlaceTx(tx, id, p.placeId, a.userId, p.days.map((day) => ({ day, byHand: true })));
    return id;
  });
}

/** Puts an item on the plan, with the places and days its level and date give; with `rules`, only those places. */
export async function putOnPlanTx(tx: Tx, actor: UserActor, clean: Clean, today: string, rules?: PlaceRule[]) {
  const id = uuidv7();
  await tx.insert(communicationItem).values({ id, ...clean, createdBy: actor.userId, datedOn: today });
  for (const p of planDates(rules ?? (await listPlaces(tx)), timingOf(clean), clean.level, today)) {
    if (p.days.length > 0) await addItemPlaceTx(tx, id, p.placeId, clean.ownerId, p.days.map((day) => ({ day, byHand: false })));
  }
  return id;
}

export async function addItem(actor: Actor | null, input: ItemInput, now: Date = new Date()) {
  return change(actor, "communication_item.added", async (tx, a) => {
    const today = churchDate(now);
    return putOnPlanTx(tx, a, await cleanItem(tx, input, today, null), today);
  });
}

/** `moveDays`: fill the days again for a changed date or level. Days set by hand stay. */
export async function updateItem(actor: Actor | null, id: string, input: ItemInput, options: { version: number; moveDays: boolean }, now: Date = new Date()) {
  return change(actor, "communication_item.changed", async (tx) => {
    const today = churchDate(now);
    const item = isId(id) ? await lockItemTx(tx, id) : null;
    if (!item) throw gone();
    if (item.version !== options?.version) throw changed();
    if (item.level === null) {
      const { clean, problems } = await cleanDirect(tx, { ...input, eventId: input?.eventId ?? "" }, item);
      const ownerId = text(input?.ownerId);
      if (!isId(ownerId) || !(await isPlanPerson(tx, ownerId))) problems.ownerId = "Choose who has it.";
      if (Object.keys(problems).length > 0) throw invalid(problems);
      await tx.update(communicationItem).set({ ...clean, ownerId, version: item.version + 1, updatedAt: new Date() }).where(eq(communicationItem.id, id));
      return id;
    }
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
