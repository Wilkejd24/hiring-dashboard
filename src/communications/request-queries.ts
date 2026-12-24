import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import type { RequestState, RequestStatus } from "./model";
import { communicationRequest } from "./schema";

/** The queries behind requests (story 22.3). Who may see what is decided in src/access/communication-requests.ts. */

export type RequestRow = typeof communicationRequest.$inferSelect;

export const statusOf = (row: Pick<RequestRow, "state" | "itemId">): RequestStatus => {
  const state = row.state as RequestState;
  if (state === "new") return "sent";
  if (state === "declined") return "declined";
  return row.itemId ? "planned" : "removed";
};

/** One person's own, newest first. */
export async function listRequestsOf(tx: Tx, userId: string) {
  return tx.select().from(communicationRequest).where(eq(communicationRequest.requestedBy, userId)).orderBy(desc(communicationRequest.createdAt), desc(communicationRequest.id));
}

/** One person's answered ones that they have not seen. */
export async function listUnseenOf(tx: Tx, userId: string) {
  return tx
    .select()
    .from(communicationRequest)
    .where(and(eq(communicationRequest.requestedBy, userId), ne(communicationRequest.state, "new"), isNull(communicationRequest.answerSeenAt)))
    .orderBy(desc(communicationRequest.updatedAt), desc(communicationRequest.id));
}

/** Everyone's unanswered ones, the longest waiting first. */
export async function listNewRequests(tx: Tx) {
  return tx
    .select({ request: communicationRequest, asker: user.name })
    .from(communicationRequest)
    .innerJoin(user, eq(user.id, communicationRequest.requestedBy))
    .where(eq(communicationRequest.state, "new"))
    .orderBy(asc(communicationRequest.createdAt), asc(communicationRequest.id));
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
    .select({ requestedBy: communicationRequest.requestedBy, asker: user.name })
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
