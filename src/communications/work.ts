import { asc, eq, inArray, sql } from "drizzle-orm";
import { user } from "@/src/core/schema";
import type { Db, Tx } from "@/src/platform/db";
import { addWorkdays, backFrom, type BriefValues, type DesignState, type PlaceDesign } from "./design";
import { dueOf, nextAhead, type Due } from "./due";
import type { ItemPlaceState, PlaceIcon } from "./model";
import { communicationDesign, communicationItem, communicationItemDate, communicationItemPlace, communicationPlace } from "./schema";

/**
 * Story 22.2: design jobs, and everything on the plan that is not ready. No permission is checked here: callers reach
 * these through `src/access/communications*.ts`.
 */

export type StoredBrief = { placeIds: string[]; values: BriefValues; touched: string[] };
export type DesignRow = Omit<typeof communicationDesign.$inferSelect, "brief" | "state"> & { state: DesignState; brief: StoredBrief };

export async function listDesigns(db: Db | Tx, itemIds?: string[]): Promise<Map<string, DesignRow>> {
  if (itemIds && itemIds.length === 0) return new Map();
  const rows = await db
    .select()
    .from(communicationDesign)
    .where(itemIds ? inArray(communicationDesign.itemId, itemIds) : undefined)
    .orderBy(asc(communicationDesign.createdAt), asc(communicationDesign.id));
  return new Map((rows as DesignRow[]).map((r) => [r.itemId, r]));
}

/** A place on an item with all its days, as far as design and lateness need it. */
export type PlaceDays = { id: string; placeId: string; state: ItemPlaceState; days: string[] };

export type DesignStatus = PlaceDesign & {
  /** The item's places that need design and are still on it. */
  pieces: PlaceDays[];
  /** The day the next step was due on: send, first draft, or final. Null once approved or nothing waits on it. */
  stepDay: string | null;
  firstEver: string;
};

/** Null when no place that needs design is on the item any more. */
export function designStatus(design: Pick<DesignRow, "state" | "brief" | "firstDraftOn" | "finalOn">, places: PlaceDays[], today: string): DesignStatus | null {
  const pieces = places.filter((p) => design.brief.placeIds.includes(p.placeId) && p.days.length > 0);
  if (pieces.length === 0) return null;
  const firstEver = pieces.flatMap((p) => p.days).sort()[0];
  const usual = backFrom(firstEver);
  let stepDay: string | null = null;
  if (pieces.some((p) => p.state !== "ready")) {
    if (design.state === "to_send") stepDay = design.brief.touched.includes("firstDraftOn") ? addWorkdays(design.brief.values.firstDraftOn, -3) : usual.sendBy;
    else if (design.state === "with_design") stepDay = design.firstDraftOn ?? usual.firstDraftOn;
    else if (design.state === "draft_back") stepDay = design.finalOn ?? usual.finalOn;
  }
  return { state: design.state, late: stepDay !== null && stepDay < today, pieces, stepDay, firstEver };
}

/** Every place on these items with all its days. */
export async function listPlaceDays(db: Db | Tx, itemIds: string[]): Promise<Map<string, PlaceDays[]>> {
  if (itemIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: communicationItemPlace.id,
      itemId: communicationItemPlace.itemId,
      placeId: communicationItemPlace.placeId,
      state: communicationItemPlace.state,
      days: sql<string[]>`array_agg(${communicationItemDate.day}::text order by ${communicationItemDate.day})`,
    })
    .from(communicationItemPlace)
    .innerJoin(communicationItemDate, eq(communicationItemDate.itemPlaceId, communicationItemPlace.id))
    .where(inArray(communicationItemPlace.itemId, itemIds))
    .groupBy(communicationItemPlace.id);
  const byItem = new Map<string, PlaceDays[]>();
  for (const r of rows) byItem.set(r.itemId, [...(byItem.get(r.itemId) ?? []), { id: r.id, placeId: r.placeId, state: r.state as ItemPlaceState, days: r.days }]);
  return byItem;
}

export type PlaceJob = {
  itemPlaceId: string;
  itemId: string;
  title: string;
  placeName: string;
  icon: PlaceIcon;
  detail: string;
  version: number;
  ownerId: string;
  owner: string;
  days: string[];
  /** The next day still ahead, or the last one passed. */
  day: string;
  due: Due;
  design: PlaceDesign | null;
};

export type DesignJob = { itemId: string; title: string; ownerId: string; owner: string; state: DesignState; day: string; due: Due };

export type OpenWork = { places: PlaceJob[]; design: DesignJob[]; lateItems: number };

/** Every place not ready and every design step still to come, with when each is due. */
export async function openWork(db: Db | Tx, today: string): Promise<OpenWork> {
  const open = await db
    .select({
      itemPlaceId: communicationItemPlace.id,
      itemId: communicationItem.id,
      title: communicationItem.title,
      placeName: communicationPlace.name,
      icon: communicationPlace.icon,
      detail: communicationItemPlace.detail,
      version: communicationItemPlace.version,
      ownerId: communicationItemPlace.ownerId,
      owner: user.name,
      itemOwnerId: communicationItem.ownerId,
      placeId: communicationItemPlace.placeId,
      days: sql<string[]>`array_agg(${communicationItemDate.day}::text order by ${communicationItemDate.day})`,
    })
    .from(communicationItemPlace)
    .innerJoin(communicationItem, eq(communicationItem.id, communicationItemPlace.itemId))
    .innerJoin(communicationPlace, eq(communicationPlace.id, communicationItemPlace.placeId))
    .innerJoin(communicationItemDate, eq(communicationItemDate.itemPlaceId, communicationItemPlace.id))
    .innerJoin(user, eq(user.id, communicationItemPlace.ownerId))
    .where(eq(communicationItemPlace.state, "to_do"))
    .groupBy(communicationItemPlace.id, communicationItem.id, communicationPlace.id, user.id)
    .orderBy(asc(communicationItem.createdAt), asc(communicationItem.id), asc(communicationPlace.position));

  const designs = await listDesigns(db, [...new Set(open.map((r) => r.itemId))]);
  const every = await listPlaceDays(db, [...designs.keys()]);
  const statuses = new Map<string, DesignStatus>();
  const design: DesignJob[] = [];
  const names = new Map((await db.select({ id: user.id, name: user.name }).from(user)).map((u) => [u.id, u.name]));
  for (const [itemId, row] of designs) {
    const mine = open.filter((r) => r.itemId === itemId);
    const status = designStatus(row, every.get(itemId) ?? [], today);
    if (!status) continue;
    statuses.set(itemId, status);
    if (status.stepDay === null) continue;
    const { title, itemOwnerId } = mine[0];
    design.push({ itemId, title, ownerId: itemOwnerId, owner: names.get(itemOwnerId) ?? "", state: status.state, day: status.stepDay, due: dueOf(nextAhead([status.stepDay], today), today) });
  }

  const places = open.map((r): PlaceJob => {
    const next = nextAhead(r.days, today);
    const status = statuses.get(r.itemId);
    const { itemPlaceId, itemId, title, placeName, detail, version, ownerId, owner, days } = r;
    return {
      itemPlaceId,
      itemId,
      title,
      placeName,
      icon: r.icon as PlaceIcon,
      detail,
      version,
      ownerId,
      owner,
      days,
      day: next ?? days[days.length - 1],
      due: dueOf(next, today),
      design: status?.pieces.some((p) => p.id === itemPlaceId) ? { state: status.state, late: status.late } : null,
    };
  });
  const late = [...places, ...design].filter((j) => j.due.kind === "late").map((j) => j.itemId);
  return { places, design, lateItems: new Set(late).size };
}
