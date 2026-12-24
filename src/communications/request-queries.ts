import { and, asc, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import type { JobKind } from "./request";
import { communicationJob, communicationRequest, communicationRequestNote } from "./schema";

/** The queries behind requests (story 22.3). Who may see what is decided in src/access/communication-requests.ts. */

export type RequestRow = typeof communicationRequest.$inferSelect;

/** One person's own, newest first. */
export async function listRequestsOf(tx: Tx, userId: string) {
  return tx.select().from(communicationRequest).where(eq(communicationRequest.requestedBy, userId)).orderBy(desc(communicationRequest.createdAt), desc(communicationRequest.id));
}

const unseenBy = (userId: string) =>
  and(eq(communicationRequest.requestedBy, userId), or(ne(communicationRequest.state, "new"), eq(communicationRequest.waitingOn, "asker")), isNull(communicationRequest.answerSeenAt));

/** One person's own with something from us they have not seen: an answer or a question. */
export async function listUnseenOf(tx: Tx, userId: string) {
  return tx
    .select()
    .from(communicationRequest)
    .where(unseenBy(userId))
    .orderBy(desc(communicationRequest.updatedAt), desc(communicationRequest.id));
}

/** Everyone's with something open: not answered yet, or changed after a yes. The longest waiting first. */
export async function listNewRequests(tx: Tx) {
  return tx
    .select({ request: communicationRequest, asker: user.name })
    .from(communicationRequest)
    .innerJoin(user, eq(user.id, communicationRequest.requestedBy))
    .where(or(eq(communicationRequest.state, "new"), eq(communicationRequest.waitingOn, "us")))
    .orderBy(asc(communicationRequest.createdAt), asc(communicationRequest.id));
}

/**
 * What has something new for one person, by where it is dealt with, each request once. `toAnswer`: for whoever
 * answers, those whose turn is ours (To do). `own`: their own with something from us they have not seen, and not
 * already in `toAnswer` (My requests). Another kind of thing for the asker joins `own`.
 */
export async function countRequestNews(tx: Tx, userId: string, answers: boolean): Promise<{ toAnswer: number; own: number }> {
  // A new request with nothing asked back has no waiting_on yet: it waits for us.
  const ours = answers ? or(and(eq(communicationRequest.state, "new"), isNull(communicationRequest.waitingOn)), eq(communicationRequest.waitingOn, "us"))! : sql`false`;
  const own = unseenBy(userId)!;
  const [row] = await tx
    .select({
      toAnswer: sql<number>`(count(*) filter (where ${ours}))::int`,
      own: sql<number>`(count(*) filter (where ${own} and (${ours}) is not true))::int`,
    })
    .from(communicationRequest)
    .where(or(own, ours));
  return { toAnswer: row?.toAnswer ?? 0, own: row?.own ?? 0 };
}

/** Locks the row, so two people acting on one request take turns. */
export async function lockRequestTx(tx: Tx, id: string): Promise<RequestRow | null> {
  const [row] = await tx.select().from(communicationRequest).where(eq(communicationRequest.id, id)).for("update");
  return row ?? null;
}

export async function askerName(tx: Tx, userId: string) {
  const [row] = await tx.select({ name: user.name }).from(user).where(eq(user.id, userId));
  return row?.name ?? "Someone who has left";
}

/** The request an item was made from, if any. */
export async function requestForItem(tx: Tx, itemId: string) {
  const [row] = await tx
    .select({ id: communicationRequest.id, requestedBy: communicationRequest.requestedBy, asker: user.name })
    .from(communicationRequest)
    .innerJoin(user, eq(user.id, communicationRequest.requestedBy))
    .where(eq(communicationRequest.itemId, itemId))
    .limit(1);
  return row ?? null;
}

/** Before an item is deleted: its asker has something new to see, unless they are the one deleting. */
export async function unseeForItemTx(tx: Tx, itemId: string, deletedBy: string) {
  const now = new Date();
  const rows = await tx.select().from(communicationRequest).where(eq(communicationRequest.itemId, itemId)).for("update");
  for (const r of rows) {
    await tx
      .update(communicationRequest)
      .set({ answerSeenAt: r.requestedBy === deletedBy ? now : null, updatedAt: now })
      .where(eq(communicationRequest.id, r.id));
  }
}

export async function readRequest(tx: Tx, id: string): Promise<RequestRow | null> {
  const [row] = await tx.select().from(communicationRequest).where(eq(communicationRequest.id, id));
  return row ?? null;
}

/** What was said about a request, oldest first. */
export async function listNotes(tx: Tx, requestId: string) {
  return tx
    .select({ id: communicationRequestNote.id, byId: communicationRequestNote.byId, by: user.name, body: communicationRequestNote.body, at: communicationRequestNote.createdAt })
    .from(communicationRequestNote)
    .innerJoin(user, eq(user.id, communicationRequestNote.byId))
    .where(eq(communicationRequestNote.requestId, requestId))
    .orderBy(asc(communicationRequestNote.createdAt), asc(communicationRequestNote.id));
}

const jobColumns = { id: communicationJob.id, requestId: communicationJob.requestId, kind: communicationJob.kind, ownerId: communicationJob.ownerId, owner: user.name, dueOn: communicationJob.dueOn, doneOn: communicationJob.doneOn, link: communicationJob.link };
export type JobRow = { id: string; requestId: string; kind: JobKind; ownerId: string; owner: string; dueOn: string | null; doneOn: string | null; link: string };

/** What is being made for a request, in the form's order (the ids are made in it). */
export async function listJobsOf(tx: Tx, requestId: string): Promise<JobRow[]> {
  return (await tx.select(jobColumns).from(communicationJob).innerJoin(user, eq(user.id, communicationJob.ownerId)).where(eq(communicationJob.requestId, requestId)).orderBy(asc(communicationJob.id))) as JobRow[];
}

/** Everything still to make, for one person or for all, by its day; those with no day come last. */
export async function listOpenJobs(tx: Tx, ownerId: string | null): Promise<(JobRow & { what: string })[]> {
  return (await tx
    .select({ ...jobColumns, what: communicationRequest.what })
    .from(communicationJob)
    .innerJoin(user, eq(user.id, communicationJob.ownerId))
    .innerJoin(communicationRequest, eq(communicationRequest.id, communicationJob.requestId))
    .where(and(isNull(communicationJob.doneOn), ownerId === null ? undefined : eq(communicationJob.ownerId, ownerId)))
    .orderBy(asc(communicationJob.dueOn), asc(communicationJob.id))) as (JobRow & { what: string })[];
}

export async function findJob(tx: Tx, id: string) {
  const [row] = await tx.select().from(communicationJob).where(eq(communicationJob.id, id));
  return row ?? null;
}
