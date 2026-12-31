import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { user } from "@/data/core/schema";
import type { Db, Tx } from "@/data/platform/db";
import { listAttachments } from "./attachments";
import { designNow, waitsForDesign, type BriefFrom, type DesignNow, type DesignStep, type DesignStored, type PlaceDesign } from "./design";
import { dueOf, nextAhead, type Due } from "./due";
import type { PlaceIcon } from "./model";
import { readAnswers } from "./request";
import { communicationDesignWork, communicationItem, communicationItemDate, communicationItemPlace, communicationJob, communicationPlace, communicationRequest } from "./schema";

/**
 * Stories 22.2 and 22.7: design jobs, and everything on the plan that is not ready. No permission is checked here:
 * callers reach these through `data/access/communication*.ts`.
 */

export type DesignRow = DesignStored & { updatedAt: Date };
export type DesignJobNow = { jobId: string; requestId: string; itemId: string | null; doneOn: string | null; stored: DesignRow | null; from: BriefFrom; attached: string; now: DesignNow };

/** Design jobs with where each is today: of these requests, of these plan items, or every one still open. */
export async function listDesignJobs(db: Db | Tx, of: { requestIds: string[] } | { itemIds: string[] } | "open", today: string): Promise<DesignJobNow[]> {
  if (of !== "open" && ("requestIds" in of ? of.requestIds : of.itemIds).length === 0) return [];
  const which = of === "open" ? isNull(communicationJob.doneOn) : "requestIds" in of ? inArray(communicationJob.requestId, of.requestIds) : and(isNotNull(communicationRequest.itemId), inArray(communicationRequest.itemId, of.itemIds));
  const rows = await db
    .select({ job: communicationJob, request: communicationRequest, design: communicationDesignWork })
    .from(communicationJob)
    .innerJoin(communicationRequest, eq(communicationRequest.id, communicationJob.requestId))
    .leftJoin(communicationDesignWork, eq(communicationDesignWork.jobId, communicationJob.id))
    .where(and(eq(communicationJob.kind, "design"), which))
    .orderBy(asc(communicationJob.createdAt), asc(communicationJob.id));
  // The file to print (story 22.16) is never one of the design's.
  const attachments = (await listAttachments(db, rows.map((r) => r.request.id))).filter((a) => a.spot !== "print");
  return rows.map(({ job, request, design }) => {
    const stored = design as DesignRow | null;
    const from = { what: request.what, audience: request.audience, onDate: request.onDate, answers: readAnswers(request.answers, request.onDate), attachments: attachments.filter((a) => a.requestId === request.id) as BriefFrom["attachments"] };
    // Story 22.13: what is attached, so a page that was opened before it changed is known to be old.
    const attached = JSON.stringify(attachments.filter((a) => a.requestId === request.id).map((a) => [a.id, a.note]));
    return { jobId: job.id, requestId: request.id, itemId: request.itemId, doneOn: job.doneOn, stored, from, attached, now: designNow(stored, job, from, today) };
  });
}

export const stepOf = (d: DesignJobNow): DesignStep => ({ state: d.now.state, late: d.now.late, day: d.now.stepDay, sentOn: d.stored?.sentOn ?? null, facts: d.now.state === "with_design" ? (d.stored?.facts ?? null) : null });

/** Where the design of each place on these items is, by the place on the item. */
export async function designByPlace(db: Db | Tx, itemIds: string[], today: string): Promise<Map<string, PlaceDesign>> {
  const found = new Map<string, PlaceDesign>();
  const designs = await listDesignJobs(db, { itemIds }, today);
  if (designs.length === 0) return found;
  const places = await db
    .select({ id: communicationItemPlace.id, itemId: communicationItemPlace.itemId, placeId: communicationItemPlace.placeId, icon: communicationPlace.icon })
    .from(communicationItemPlace)
    .innerJoin(communicationPlace, eq(communicationPlace.id, communicationItemPlace.placeId))
    .where(inArray(communicationItemPlace.itemId, designs.map((d) => d.itemId!)));
  for (const p of places) {
    const design = designs.find((d) => d.itemId === p.itemId && waitsForDesign({ placeId: p.placeId, icon: p.icon as PlaceIcon }, d.stored?.brief, d.from.answers));
    if (design) found.set(p.id, { state: design.now.state, late: design.now.late });
  }
  return found;
}

export type PlaceJob = {
  itemPlaceId: string;
  itemId: string;
  title: string;
  placeId: string;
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

/** `late`: things with something late: a place, a design step or anything else being made. */
export type OpenWork = { places: PlaceJob[]; late: number };

/** Every place not ready, with when each is due. */
export async function openWork(db: Db | Tx, today: string): Promise<OpenWork> {
  const open = await db
    .select({
      itemPlaceId: communicationItemPlace.id,
      itemId: communicationItem.id,
      title: communicationItem.title,
      placeId: communicationPlace.id,
      placeName: communicationPlace.name,
      icon: communicationPlace.icon,
      detail: communicationItemPlace.detail,
      version: communicationItemPlace.version,
      ownerId: communicationItemPlace.ownerId,
      owner: user.name,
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

  const designs = await designByPlace(db, [...new Set(open.map((r) => r.itemId))], today);
  const places = open.map((r): PlaceJob => {
    const next = nextAhead(r.days, today);
    const { itemPlaceId, itemId, title, placeId, placeName, detail, version, ownerId, owner, days } = r;
    return {
      itemPlaceId,
      itemId,
      title,
      placeId,
      placeName,
      icon: r.icon as PlaceIcon,
      detail,
      version,
      ownerId,
      owner,
      days,
      day: next ?? days[days.length - 1],
      due: dueOf(next, today),
      design: designs.get(itemPlaceId) ?? null,
    };
  });
  const jobs = await db
    .select({ dueOn: communicationJob.dueOn, requestId: communicationJob.requestId, itemId: communicationRequest.itemId })
    .from(communicationJob)
    .innerJoin(communicationRequest, eq(communicationRequest.id, communicationJob.requestId))
    .where(and(isNull(communicationJob.doneOn), sql`${communicationJob.dueOn} < ${today}`));
  const steps = (await listDesignJobs(db, "open", today)).filter((d) => d.now.late);
  const late = [...places.filter((p) => p.due.kind === "late").map((p) => p.itemId), ...[...jobs, ...steps].map((j) => j.itemId ?? j.requestId)];
  return { places, late: new Set(late).size };
}
