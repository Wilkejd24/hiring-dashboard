import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import type { ActionResult } from "@/src/core/result";
import type { Permission } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import { isDay } from "@/src/communications/days";
import {
  BRIEF_TEXT_MAX,
  blankBrief,
  designDates,
  DESIGN_STATES,
  FILE_TYPES,
  fillBrief,
  refreshable,
  refreshBrief,
  SIZES,
  touchedBy,
  addWorkdays,
  type BriefValues,
  type DesignState,
  type FilledKey,
  type FilledValues,
} from "@/src/communications/design";
import { nextAhead } from "@/src/communications/due";
import { listItemPlaces, listPlaces, lockItemTx, readDesignUrl, readItem, type ItemPlace, type ItemRow } from "@/src/communications/plan";
import { communicationDesign } from "@/src/communications/schema";
import { designStatus, listDesigns, type DesignRow, type PlaceDays } from "@/src/communications/work";
import { assertOpenTx, change, changed, gone, invalid } from "./communications";
import { withAccess, type Actor } from "./index";

/**
 * Story 22.2: design work on an item and its brief. Reading and changing need `communications.manage` and the module
 * open. Nothing is sent anywhere. Events hold ids and state names only, never the brief's words.
 */

const MANAGE: Permission = "communications.manage";
const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

export type DesignCard = {
  state: DesignState;
  version: string;
  placeIds: string[];
  pieces: string[];
  sentOn: string | null;
  sendBy: string;
  firstDraftOn: string;
  finalOn: string;
  /** Too late for the usual dates; these are the earliest honest ones. */
  tooLate: boolean;
  late: boolean;
  /** The first day a piece goes out. */
  firstOut: string;
  designUrl: string;
};

const placeDays = (places: ItemPlace[]): PlaceDays[] => places.map((p) => ({ id: p.id, placeId: p.placeId, state: p.state, days: p.days.map((d) => d.day) }));

/** Everything worked out about one item's design from what is stored and what the item says now. */
async function context(tx: Tx, item: ItemRow, design: DesignRow, today: string) {
  const itemPlaces = await listItemPlaces(tx, item.id);
  const status = designStatus(design, placeDays(itemPlaces), today);
  if (!status) return null;
  const rules = await listPlaces(tx);
  const pieces = itemPlaces
    .filter((p) => status.pieces.some((x) => x.id === p.id))
    .map((p) => {
      const rule = rules.find((r) => r.id === p.placeId)!;
      return { icon: rule.icon, name: rule.name, detail: p.detail };
    });
  // Before it is sent the dates work back from today; once sent they are measured from the day it went.
  const asOf = design.state === "to_send" ? today : (design.sentOn ?? today);
  const all = status.pieces.flatMap((p) => p.days);
  const firstOut = design.state === "to_send" ? (nextAhead(all, today) ?? today) : status.firstEver;
  const honest = designDates(firstOut, asOf);
  const fresh: FilledValues = fillBrief(item, pieces, honest);
  const values = { ...design.brief.values };
  // Until it is sent, dates the person has not typed are never past ones; when it is too late they simply are the
  // earliest honest ones, which move with the day (nothing about the item changed, so nothing to offer).
  if (design.state === "to_send") {
    const untouched = (["firstDraftOn", "finalOn"] as const).filter((key) => !design.brief.touched.includes(key));
    if (honest.tooLate || untouched.some((key) => values[key] < today)) for (const key of untouched) values[key] = honest[key];
  }
  const usualSendBy = addWorkdays(values.firstDraftOn, -3);
  const sendBy = usualSendBy >= today ? usualSendBy : honest.sendBy;
  return { itemPlaces, status, pieces, honest, fresh, values, sendBy, firstOut };
}

export async function readDesignCardTx(tx: Tx, item: ItemRow, today: string): Promise<DesignCard | null> {
  const design = (await listDesigns(tx, [item.id])).get(item.id);
  if (!design) return null;
  const c = await context(tx, item, design, today);
  if (!c) return null;
  return {
    state: design.state,
    version: design.updatedAt.toISOString(),
    placeIds: design.brief.placeIds,
    pieces: c.pieces.map((p) => p.name),
    sentOn: design.sentOn,
    sendBy: c.sendBy,
    firstDraftOn: c.values.firstDraftOn,
    finalOn: c.values.finalOn,
    tooLate: design.state === "to_send" && c.honest.tooLate,
    late: c.status.late,
    firstOut: c.firstOut,
    designUrl: await readDesignUrl(tx),
  };
}

/** The design card of an item's page. Null when it has no design work. */
export async function getDesignCard(actor: Actor | null, itemId: string, now: Date = new Date()): Promise<DesignCard | null> {
  return withAccess<DesignCard | null>(actor, { permission: MANAGE, action: "communication_item.design_viewed", record: { type: "communication_item", id: itemId } }, async (tx, a) => {
    await assertOpenTx(tx, a);
    const item = isId(itemId) ? await readItem(tx, itemId) : null;
    return item ? readDesignCardTx(tx, item, churchDate(now)) : null;
  });
}

export type Brief = {
  itemId: string;
  itemTitle: string;
  card: DesignCard;
  values: BriefValues;
  /** Filled fields the item has since changed and the person has not. */
  stale: FilledKey[];
};

/** One item's brief, or null when it has no design work. */
export async function getBrief(actor: Actor | null, itemId: string, now: Date = new Date()): Promise<Brief | null> {
  return withAccess<Brief | null>(actor, { permission: MANAGE, action: "communication_item.brief_viewed", record: { type: "communication_item", id: itemId } }, async (tx, a) => {
    await assertOpenTx(tx, a);
    const item = isId(itemId) ? await readItem(tx, itemId) : null;
    if (!item) return null;
    const today = churchDate(now);
    const design = (await listDesigns(tx, [item.id])).get(item.id);
    const c = design && (await context(tx, item, design, today));
    const card = c ? await readDesignCardTx(tx, item, today) : null;
    if (!design || !c || !card) return null;
    return { itemId: item.id, itemTitle: item.title, card, values: c.values, stale: refreshable(c.values, design.brief.touched, c.fresh) };
  });
}

async function lockDesignTx(tx: Tx, itemId: string, version: string, today: string) {
  const item = isId(itemId) ? await lockItemTx(tx, itemId) : null;
  if (!item) throw gone();
  const design = (await listDesigns(tx, [item.id])).get(item.id);
  if (!design || design.updatedAt.toISOString() !== version) throw changed();
  const c = await context(tx, item, design, today);
  if (!c) throw changed();
  return { item, design, ...c };
}

async function writeTx(tx: Tx, id: string, set: Partial<typeof communicationDesign.$inferInsert>) {
  await tx.update(communicationDesign).set({ ...set, updatedAt: new Date() }).where(eq(communicationDesign.id, id));
}

/** Which of the item's places need design. None removes the design work and its brief. */
export async function setDesignPlaces(actor: Actor | null, itemId: string, placeIds: string[], now: Date = new Date()): Promise<ActionResult<{ id: string }>> {
  return change(actor, "communication_item.design_places_set", async (tx, a) => {
    const item = isId(itemId) ? await lockItemTx(tx, itemId) : null;
    if (!item) throw gone();
    const itemPlaces = await listItemPlaces(tx, itemId);
    const wanted = Array.isArray(placeIds) ? [...new Set(placeIds)] : [];
    if (!wanted.every((id) => itemPlaces.some((p) => p.placeId === id))) throw invalid({ places: "Choose from where this is going." });
    const existing = (await listDesigns(tx, [itemId])).get(itemId);
    if (wanted.length === 0) {
      if (existing) await tx.delete(communicationDesign).where(eq(communicationDesign.id, existing.id));
      return itemId;
    }
    const today = churchDate(now);
    const rules = await listPlaces(tx);
    const chosen = itemPlaces.filter((p) => wanted.includes(p.placeId));
    const pieces = chosen.map((p) => {
      const rule = rules.find((r) => r.id === p.placeId)!;
      return { icon: rule.icon, name: rule.name, detail: p.detail };
    });
    const asOf = existing && existing.state !== "to_send" ? (existing.sentOn ?? today) : today;
    const first = nextAhead(
      chosen.flatMap((p) => p.days.map((d) => d.day)),
      asOf,
    );
    const fresh = fillBrief(item, pieces, designDates(first ?? asOf, asOf));
    if (!existing) {
      const values = blankBrief(fresh);
      const stamp = new Date();
      await tx.insert(communicationDesign).values({ id: uuidv7(), itemId, createdBy: a.userId, brief: { placeIds: wanted, values, touched: [] }, createdAt: stamp, updatedAt: stamp });
    } else {
      // The person changed the pieces themselves, so what they have not typed follows at once.
      const values = refreshBrief(existing.brief.values, existing.brief.touched, fresh);
      // All the earlier pieces were taken off the item: what is chosen now is new work, not yet sent.
      const anew = !itemPlaces.some((p) => existing.brief.placeIds.includes(p.placeId));
      await writeTx(tx, existing.id, { brief: { ...existing.brief, placeIds: wanted, values }, ...(anew ? { state: "to_send", sentOn: null, firstDraftOn: null, finalOn: null } : {}) });
    }
    return itemId;
  });
}

const line = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max + 1) : "");
const yesNo = (value: unknown) => (value === true || value === false ? value : null);
const chosenFrom = <T extends string>(all: readonly T[], value: unknown) => all.filter((x) => Array.isArray(value) && value.includes(x));

/** A date typed by a person may not be in the past; one already there may stay. */
function cleanBrief(input: BriefValues, before: BriefValues, today: string): BriefValues {
  const values: BriefValues = {
    title: line(input?.title, BRIEF_TEXT_MAX),
    finalized: yesNo(input?.finalized),
    content: line(input?.content, BRIEF_TEXT_MAX),
    firstDraftOn: line(input?.firstDraftOn, 10),
    finalOn: line(input?.finalOn, 10),
    sizes: chosenFrom(SIZES, input?.sizes),
    bleeds: input?.bleeds === true,
    audience: line(input?.audience, BRIEF_TEXT_MAX),
    inspiration: line(input?.inspiration, BRIEF_TEXT_MAX),
    description: line(input?.description, BRIEF_TEXT_MAX),
    fileTypes: chosenFrom(FILE_TYPES, input?.fileTypes),
    stockPhotos: yesNo(input?.stockPhotos),
  };
  const problems: Record<string, string> = {};
  for (const key of ["title", "content", "audience", "inspiration", "description"] as const) {
    if (values[key].length > BRIEF_TEXT_MAX) problems[key] = `Keep this under ${BRIEF_TEXT_MAX} characters.`;
  }
  for (const key of ["firstDraftOn", "finalOn"] as const) {
    if (!isDay(values[key])) problems[key] = "Choose a date.";
    else if (values[key] !== before[key] && values[key] < today) problems[key] = "Choose today or a later day.";
  }
  if (!problems.firstDraftOn && !problems.finalOn && values.finalOn < values.firstDraftOn) problems.finalOn = "The final date is before the first draft.";
  if (Object.keys(problems).length > 0) throw invalid(problems);
  return values;
}

const stateSet = (state: DesignState, sentOn: string | null, values: BriefValues, today: string) => ({
  state,
  sentOn: state === "to_send" ? null : (sentOn ?? today),
  firstDraftOn: state === "to_send" ? null : values.firstDraftOn,
  finalOn: state === "to_send" ? null : values.finalOn,
});

/** Saves the brief as typed; `state` moves the work along in the same step ("I've sent it"). */
export async function saveBrief(actor: Actor | null, itemId: string, input: { version: string; values: BriefValues; state?: DesignState }, now: Date = new Date()) {
  return change(actor, "communication_item.brief_saved", async (tx) => {
    const today = churchDate(now);
    const d = await lockDesignTx(tx, itemId, input?.version, today);
    const values = cleanBrief(input.values, d.values, today);
    const state = input.state ?? d.design.state;
    if (!DESIGN_STATES.includes(state)) throw invalid({ state: "Choose where it is." });
    await writeTx(tx, d.design.id, { brief: { ...d.design.brief, values, touched: touchedBy(d.values, values, d.design.brief.touched) }, ...stateSet(state, d.design.sentOn, values, today) });
    return itemId;
  });
}

/** Fills again what the person has not touched. */
export async function refreshDesignBrief(actor: Actor | null, itemId: string, version: string, now: Date = new Date()) {
  return change(actor, "communication_item.brief_refreshed", async (tx) => {
    const today = churchDate(now);
    const d = await lockDesignTx(tx, itemId, version, today);
    const values = refreshBrief(d.values, d.design.brief.touched, d.fresh);
    await writeTx(tx, d.design.id, { brief: { ...d.design.brief, values }, ...(d.design.state === "to_send" ? {} : { firstDraftOn: values.firstDraftOn, finalOn: values.finalOn }) });
    return itemId;
  });
}

/** A person moves the work along, or back to put a mistake right. */
export async function setDesignState(actor: Actor | null, itemId: string, version: string, state: DesignState, now: Date = new Date()) {
  return change(actor, "communication_item.design_state_set", async (tx) => {
    const today = churchDate(now);
    const d = await lockDesignTx(tx, itemId, version, today);
    if (!DESIGN_STATES.includes(state)) throw invalid({ state: "Choose where it is." });
    // What was on screen when it went is what was sent.
    await writeTx(tx, d.design.id, { brief: { ...d.design.brief, values: d.values }, ...stateSet(state, d.design.sentOn, d.values, today) });
    return itemId;
  });
}
