/** Finance's side of a hand-in: seeing it, marking it paid back and sending things back. */

import { and, eq, inArray, isNull } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { user } from "@/data/core/schema";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { whoCan } from "@/data/identity/who-can";
import type { Tx } from "@/data/platform/db";
import { markPaidTx, readHandIns, sendBackTx, undoPaidTx, type HandInSummary, type HandInWho } from "@/data/receipts/hand-in";
import { NOTE_MAX } from "@/data/receipts/hand-in-model";
import { receiptFile, receiptHandIn, receiptHandInItem } from "@/data/receipts/schema";
import { type Actor, type UserActor } from "./index";
import { CLOSED, HAND_IN_GONE, run } from "./receipts-hand-in-access";
import { isId } from "@/data/core/ids";

/** Whether this finance person may finish a hand-in: not their own, and not one they made for someone else, unless there is nobody else to. */
async function mayFinishTx(tx: Tx, actor: UserActor) {
  const others = await tx.select({ id: user.id }).from(user).where(and(whoCan("receipts.finance"), whoCan("receipts.use"), eq(user.active, true)));
  const alone = !others.some((o) => o.id !== actor.userId);
  return (h: HandInWho) => (h.ownerId !== actor.userId && h.handedInBy !== actor.userId) || alone;
}

export const OWN_HAND_IN = "This is your own hand-in. Someone else in finance has to do this.";
export const MADE_HAND_IN = "You handed this in for them. Someone else in finance has to do this.";

export type FinanceList = {
  waiting: (HandInSummary & { mine: boolean })[];
  /** The reader, to tell which hand-ins they made for someone else. */
  readerId: string;
  finished: HandInSummary[];
  /** Whether one's own hand-in may be finished, for want of anyone else. */
  alone: boolean;
  people: { id: string; name: string }[];
  years: string[];
};

/** The search by person and year, the same for the list and its spreadsheet. */
export const matches = (h: HandInSummary, search: { person?: string; year?: string }) => (!search.person || h.ownerId === search.person) && (!search.year || churchDate(h.handedInAt).startsWith(search.year));

export async function getFinance(actor: Actor | null, search: { person?: string; year?: string } = {}): Promise<FinanceList | null> {
  return run(
    actor,
    "receipts.finance",
    "receipt_hand_in.finance_listed",
    null,
    async (tx, a) => {
      const all = await readHandIns(tx, {});
      const may = await mayFinishTx(tx, a);
      const finished = all.filter((h) => h.state === "finished");
      return {
        waiting: all.filter((h) => h.state === "open").reverse().map((h) => ({ ...h, mine: h.ownerId === a.userId })),
        finished: finished.filter((h) => matches(h, search)),
        alone: may({ ownerId: a.userId, handedInBy: null }),
        readerId: a.userId,
        people: [...new Map(finished.map((h) => [h.ownerId, h.ownerName]))].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name)),
        years: [...new Set(finished.map((h) => churchDate(h.handedInAt).slice(0, 4)))].sort().reverse(),
      };
    },
    (r) => ({ count: r.waiting.length + r.finished.length }),
  );
}

export type FinanceHandIn = HandInSummary & {
  mine: boolean;
  mayFinish: boolean;
  /** Each held receipt's file ids, in page order. */
  files: Record<string, { id: string; kind: "image" | "pdf"; hasReadable: boolean; mediaType: string }[]>;
};

export async function getFinanceHandIn(actor: Actor | null, id: string): Promise<FinanceHandIn | null> {
  return run(actor, "receipts.finance", "receipt_hand_in.finance_viewed", isId(id) ? id : null, async (tx, a) => {
    if (!isId(id)) return null;
    const [found] = await readHandIns(tx, { id });
    if (!found) return null;
    const receiptIds = found.content.receipts.map((r) => r.id);
    const rows = receiptIds.length ? await tx.select().from(receiptFile).where(inArray(receiptFile.receiptId, receiptIds)).orderBy(receiptFile.position, receiptFile.createdAt) : [];
    const files: FinanceHandIn["files"] = {};
    for (const f of rows) (files[f.receiptId] ??= []).push({ id: f.id, kind: f.kind, hasReadable: f.readableKey !== null, mediaType: f.mediaType });
    return { ...found, mine: found.ownerId === a.userId, mayFinish: (await mayFinishTx(tx, a))(found), files };
  });
}

async function finance<T>(actor: Actor | null, action: string, id: string, work: (tx: Tx, actor: UserActor, may: (handIn: HandInWho) => boolean) => Promise<ActionResult<T>>, details?: (r: ActionResult<T>) => Record<string, unknown>): Promise<ActionResult<T>> {
  if (!isId(id)) return fail("not_found", HAND_IN_GONE);
  const done = await run<ActionResult<T>>(actor, "receipts.finance", action, id, async (tx, a) => work(tx, a, await mayFinishTx(tx, a)), details);
  return done ?? fail("not_found", CLOSED);
}

const whoOf = async (tx: Tx, id: string) => (await tx.select({ ownerId: receiptHandIn.ownerId, handedInBy: receiptHandIn.handedInBy }).from(receiptHandIn).where(eq(receiptHandIn.id, id)))[0];
/** Why this person may not act on it. */
const notTheirs = async <T>(tx: Tx, id: string, actor: UserActor) => fail<T>("own", (await whoOf(tx, id))?.ownerId === actor.userId ? OWN_HAND_IN : MADE_HAND_IN);

export async function markPaidBack(actor: Actor | null, id: string) {
  return finance<{ id: string; own: boolean }>(
    actor,
    "receipt_hand_in.paid_back",
    id,
    async (tx, a, may) => {
      const result = await markPaidTx(tx, id, a.userId, may);
      if (result === "gone") return fail("not_found", HAND_IN_GONE);
      if (result === "own") return notTheirs(tx, id, a);
      const who = await whoOf(tx, id);
      return ok({ id, own: who?.ownerId === a.userId || who?.handedInBy === a.userId });
    },
    // Someone finishing their own, for want of anyone else, is recorded as that.
    (r) => (r.ok ? { own: r.data.own } : { reason: r.error.code }),
  );
}

export async function undoPaidBack(actor: Actor | null, id: string) {
  return finance<{ id: string }>(actor, "receipt_hand_in.paid_back_undone", id, async (tx, a, may) => {
    const result = await undoPaidTx(tx, id, may);
    if (result === "gone") return fail("not_found", HAND_IN_GONE);
    return result === "own" ? notTheirs(tx, id, a) : ok({ id });
  });
}

export async function sendBack(actor: Actor | null, id: string, itemId: string, note: unknown) {
  const text = typeof note === "string" ? note.trim() : "";
  if (!text || text.length > NOTE_MAX) return fail<{ id: string; emptied: boolean }>("invalid", text ? `Use at most ${NOTE_MAX} characters.` : "Say what needs fixing.", { note: "Say what needs fixing." });
  if (!isId(itemId)) return fail<{ id: string; emptied: boolean }>("not_found", HAND_IN_GONE);
  // `emptied`: nothing is left in the hand-in, so its page is gone.
  return finance<{ id: string; emptied: boolean }>(actor, "receipt_hand_in.sent_back", id, async (tx, a, may) => {
    const result = await sendBackTx(tx, id, itemId, a.userId, text, may);
    if (result === "gone") return fail("not_found", HAND_IN_GONE);
    if (result === "finished") return fail("finished", "This has been marked paid back. Undo that first.");
    return result === "own" ? notTheirs(tx, id, a) : ok({ id, emptied: (await readHandIns(tx, { id })).length === 0 });
  });
}

/** The keys of a handed-in receipt's file, for finance only. Held by a hand-in now, or nothing. */
export async function findHandedInFile(actor: Actor | null, fileId: string) {
  if (!isId(fileId)) return null;
  return run(actor, "receipts.finance", "receipt_file.finance_viewed", null, async (tx) => {
    const [row] = await tx
      .select({ file: receiptFile })
      .from(receiptFile)
      .innerJoin(receiptHandInItem, eq(receiptHandInItem.receiptId, receiptFile.receiptId))
      .innerJoin(receiptHandIn, eq(receiptHandIn.id, receiptHandInItem.handInId))
      .where(and(eq(receiptFile.id, fileId), eq(receiptHandInItem.receiptId, receiptFile.receiptId), inArray(receiptHandIn.state, ["open", "finished"]), isNull(receiptHandInItem.releasedAt)));
    return row?.file ?? null;
  });
}
