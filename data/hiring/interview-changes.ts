// Changes and cancels a saved interview.

import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { UUID, type PlaceKind, type InterviewInput } from "./interview-input";

export type ChangedField = "time" | "length" | "place" | "interviewers" | "title" | "note";

export type InterviewRow = typeof schema.interview.$inferSelect;

/** The interview row, locked for the rest of the transaction. Null when unknown. */
export async function lockInterviewTx(tx: Tx, interviewId: string): Promise<InterviewRow | null> {
  if (!UUID.test(interviewId)) return null;
  const [row] = await tx.select().from(schema.interview).where(eq(schema.interview.id, interviewId)).for("update");
  return row ?? null;
}

/** The staff ids on an interview. */
export async function interviewerIdsTx(tx: Tx, interviewId: string): Promise<string[]> {
  const rows = await tx
    .select({ userId: schema.interviewInterviewer.userId })
    .from(schema.interviewInterviewer)
    .where(eq(schema.interviewInterviewer.interviewId, interviewId));
  return rows.map((r) => r.userId).sort();
}

/** Which parts of the interview differ between what is saved and what the form says. */
export function diffInterview(
  old: { title: string; startsAt: Date | null; lengthMinutes: number; placeKind: PlaceKind; place: string | null; note: string | null; interviewerIds: string[] },
  next: { title: string; startsAt: Date; lengthMinutes: number; placeKind: PlaceKind; place: string | null; note: string | null; interviewerIds: string[] },
): { fields: ChangedField[]; added: string[]; removed: string[] } {
  const fields: ChangedField[] = [];
  if (old.startsAt?.getTime() !== next.startsAt.getTime()) fields.push("time");
  if (old.lengthMinutes !== next.lengthMinutes) fields.push("length");
  const nextPlace = next.placeKind === "meet" ? null : next.place;
  if (old.placeKind !== next.placeKind || (old.place ?? null) !== (nextPlace ?? null)) fields.push("place");
  const was = new Set(old.interviewerIds);
  const is = new Set(next.interviewerIds);
  const added = next.interviewerIds.filter((id) => !was.has(id));
  const removed = old.interviewerIds.filter((id) => !is.has(id));
  if (added.length > 0 || removed.length > 0) fields.push("interviewers");
  if (old.title !== next.title) fields.push("title");
  if ((old.note ?? null) !== (next.note ?? null)) fields.push("note");
  return { fields, added, removed };
}

/** Saves a change to a Scheduled interview: its fields, its interviewers, and the new `sequence` / Meet link. */
export async function updateInterviewTx(
  tx: Tx,
  interviewId: string,
  input: InterviewInput,
  extra: { sequence: number; meetUrl: string | null; interviewerIds: string[] },
): Promise<void> {
  const now = new Date();
  await tx
    .update(schema.interview)
    .set({
      title: input.title,
      startsAt: input.startsAt,
      lengthMinutes: input.lengthMinutes,
      placeKind: input.placeKind,
      place: input.placeKind === "meet" ? null : input.place,
      meetUrl: extra.meetUrl,
      note: input.note,
      interviewerNote: input.interviewerNote,
      sequence: extra.sequence,
      updatedAt: now,
    })
    .where(eq(schema.interview.id, interviewId));
  const current = new Set(await interviewerIdsTx(tx, interviewId));
  const wanted = new Set(extra.interviewerIds);
  const drop = [...current].filter((id) => !wanted.has(id));
  const add = [...wanted].filter((id) => !current.has(id));
  if (drop.length > 0) {
    await tx.delete(schema.interviewInterviewer).where(and(eq(schema.interviewInterviewer.interviewId, interviewId), inArray(schema.interviewInterviewer.userId, drop)));
  }
  if (add.length > 0) await tx.insert(schema.interviewInterviewer).values(add.map((userId) => ({ interviewId, userId, createdAt: now })));
}

/** Marks a Scheduled interview Cancelled (by a person, or by the Google sync when `cancelledBy` is null). */
export async function markCancelledTx(tx: Tx, interviewId: string, by: { userId: string | null; note: string | null; sequence?: number; googleChange?: boolean }, now: Date): Promise<void> {
  await tx
    .update(schema.interview)
    .set({
      status: "cancelled",
      cancelledAt: now,
      cancelledBy: by.userId,
      cancelNote: by.note,
      ...(by.sequence !== undefined ? { sequence: by.sequence } : {}),
      ...(by.googleChange ? { googleChange: "cancelled" as const, googleChangeAt: now } : {}),
      updatedAt: now,
    })
    .where(eq(schema.interview.id, interviewId));
}
