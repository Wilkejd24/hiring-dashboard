import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "../core/schema";
import type { Db, Tx } from "../platform/db";
import { handInTotals, type HandInReceipt, type HandInTrip } from "./hand-in-model";
import { effectiveMilesX100, rateForDate } from "./mileage";
import type { HandInState } from "./model";
import { listRates } from "./rates";
import { receipt, receiptAccount, receiptHandIn, receiptHandInItem, receiptSplit, receiptTrip } from "./schema";

/**
 * Handing in, taking back, paying back and sending back (story 21.4). Every change here runs in the caller's one
 * transaction, locks what it changes, and either does all of it or nothing. Who may call which is decided in
 * `src/access/receipts-hand-in.ts`.
 */

type ReceiptRow = typeof receipt.$inferSelect;
type TripRow = typeof receiptTrip.$inferSelect;

async function accountsOf(db: Db | Tx, ids: string[]) {
  const rows = ids.length
    ? await db
        .select({ receiptId: receiptSplit.receiptId, accountId: receiptSplit.accountId, amountCents: receiptSplit.amountCents, number: receiptAccount.number, name: receiptAccount.name })
        .from(receiptSplit)
        .leftJoin(receiptAccount, eq(receiptAccount.id, receiptSplit.accountId))
        .where(inArray(receiptSplit.receiptId, ids))
        .orderBy(asc(receiptSplit.position))
    : [];
  return (id: string) => rows.filter((r) => r.receiptId === id);
}

/** The latest note finance sent each of these back with, for those that have not been handed in again since. */
export async function notesFor(db: Db | Tx, ownerId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ receiptId: receiptHandInItem.receiptId, tripId: receiptHandInItem.tripId, sentBackAt: receiptHandInItem.sentBackAt, note: receiptHandInItem.sentBackNote })
    .from(receiptHandInItem)
    .innerJoin(receiptHandIn, eq(receiptHandIn.id, receiptHandInItem.handInId))
    .where(eq(receiptHandInItem.ownerId, ownerId))
    .orderBy(desc(receiptHandIn.handedInAt), desc(receiptHandIn.id));
  const seen = new Set<string>();
  const notes = new Map<string, string>();
  for (const r of rows) {
    const id = (r.receiptId ?? r.tripId)!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (r.sentBackAt && r.note) notes.set(id, r.note);
  }
  return notes;
}

async function receiptViews(db: Db | Tx, rows: ReceiptRow[], notes: Map<string, string>): Promise<HandInReceipt[]> {
  const accounts = await accountsOf(db, rows.map((r) => r.id));
  return rows.map((r) => {
    const splits = accounts(r.id);
    const problem = r.draft || r.totalCents === null || r.date === null ? "check" : splits.length === 0 || splits.some((s) => !s.number) ? "account" : null;
    return {
      id: r.id,
      vendor: r.vendor,
      date: r.date,
      cents: r.totalCents,
      paidBy: r.paidBy,
      purpose: r.purpose,
      accounts: splits.filter((s) => s.number).map((s) => ({ number: s.number!, name: s.name!, amountCents: s.amountCents })),
      problem,
      note: notes.get(r.id) ?? null,
    };
  });
}

const tripView = (t: TripRow, rate: number | null, notes: Map<string, string>): HandInTrip => ({
  id: t.id,
  date: t.date,
  from: t.fromLabel ?? "",
  to: t.toLabel ?? "",
  purpose: t.purpose,
  totalMiles: effectiveMilesX100(t),
  roundTrip: t.roundTrip,
  rate,
  problem: rate === null ? "rate" : null,
  note: notes.get(t.id) ?? null,
});

const notHandedIn = (table: typeof receipt | typeof receiptTrip, ownerId: string) => and(eq(table.ownerId, ownerId), eq(table.state, "to_hand_in"));

/** How many of the owner's receipts, or trips, were sent back and are not handed in again: those `toHandIn` gives a note. */
export async function countSentBack(db: Db | Tx, ownerId: string, kind: "receipt" | "trip"): Promise<number> {
  const table = kind === "receipt" ? receipt : receiptTrip;
  const notes = await notesFor(db, ownerId);
  if (notes.size === 0) return 0;
  const rows = await db.select({ id: table.id }).from(table).where(notHandedIn(table, ownerId));
  return rows.filter((r) => notes.has(r.id)).length;
}

/**
 * Everything the owner has not handed in, ready or not. `every` also gives all their receipts, in any state, from the
 * same read (story 21.12: Home's latest ones).
 */
export async function toHandIn(db: Db | Tx, ownerId: string, every = false): Promise<{ receipts: HandInReceipt[]; trips: HandInTrip[]; all: ReceiptRow[] }> {
  const all = await db
    .select()
    .from(receipt)
    .where(every ? eq(receipt.ownerId, ownerId) : notHandedIn(receipt, ownerId))
    .orderBy(desc(receipt.date), desc(receipt.createdAt));
  const rows = every ? all.filter((r) => r.state === "to_hand_in") : all;
  const trips = await db
    .select()
    .from(receiptTrip)
    .where(notHandedIn(receiptTrip, ownerId))
    .orderBy(desc(receiptTrip.date), desc(receiptTrip.createdAt));
  const notes = await notesFor(db, ownerId);
  const rates = await listRates(db);
  return { receipts: await receiptViews(db, rows, notes), trips: trips.map((t) => tripView(t, rateForDate(rates, t.date)?.rate ?? null, notes)), all };
}

/** Story 21.12: these of the owner's saved receipts, in any state, with where each stands. */
export async function listedReceipts(db: Db | Tx, ownerId: string, ids: string[]) {
  const rows = ids.length
    ? await db
        .select()
        .from(receipt)
        .where(and(eq(receipt.ownerId, ownerId), inArray(receipt.id, ids), eq(receipt.draft, false)))
        .orderBy(desc(receipt.date), desc(receipt.createdAt))
    : [];
  const views = await receiptViews(db, rows, new Map());
  return rows.map((row, i) => ({ state: row.state, handedInAt: row.handedInAt, view: views[i]! }));
}

/** Money of the person's own that is handed in and not yet paid back, at the rates it was handed in at. */
export async function owedCents(db: Db | Tx, ownerId: string): Promise<number> {
  const receipts = await db
    .select({ cents: receipt.totalCents, paidBy: receipt.paidBy })
    .from(receipt)
    .where(and(eq(receipt.ownerId, ownerId), eq(receipt.state, "handed_in"), eq(receipt.paidBy, "own")));
  // Rounded once for each hand-in, as finance pays them.
  const trips = await db
    .select({ handInId: receiptHandInItem.handInId, miles: receiptTrip.miles, roundTrip: receiptTrip.roundTrip, rate: receiptHandInItem.rate })
    .from(receiptTrip)
    .innerJoin(receiptHandInItem, and(eq(receiptHandInItem.tripId, receiptTrip.id), isNull(receiptHandInItem.releasedAt)))
    .where(and(eq(receiptTrip.ownerId, ownerId), eq(receiptTrip.state, "handed_in")));
  const byHandIn = Map.groupBy(trips, (t) => t.handInId);
  return [...byHandIn.values()].reduce(
    (sum, group) => sum + handInTotals([], group.map((t) => ({ totalMiles: effectiveMilesX100(t), rate: t.rate }))).mileageCents,
    handInTotals(receipts, []).totalCents,
  );
}

export type HandInRequest = { receiptIds: string[]; tripIds: string[]; totalCents: number };
export type HandInResult = { handInId: string; count: number; totalCents: number } | { refused: "gone" | "handed" | "not_ready" | "changed" };

export type HandInOptions = {
  /** Story 19.9: who handed it in for the owner. */
  handedInBy?: string | null;
  /** Story 21.11: while Finance is not in use, a receipt with no account can be handed in. */
  noAccount?: boolean;
  /** Story 21.11: it was emailed. The press made this id, so that the same press finds the hand-in again. */
  emailed?: { id: string };
};

/**
 * Hands in exactly what was ticked, or nothing. The rows are locked in id order, so a second press, or a second
 * phone, waits and then finds them held: by one hand-in of just these, which is the answer it gets too.
 * `totalCents` is what the person saw; a receipt or rate changed since then hands in nothing.
 */
export async function handInTx(tx: Tx, ownerId: string, input: HandInRequest, now: Date = new Date(), options: HandInOptions = {}): Promise<HandInResult> {
  const receiptIds = [...new Set(input.receiptIds)].sort();
  const tripIds = [...new Set(input.tripIds)].sort();
  const receipts = receiptIds.length
    ? await tx.select().from(receipt).where(and(eq(receipt.ownerId, ownerId), inArray(receipt.id, receiptIds))).orderBy(asc(receipt.id)).for("update")
    : [];
  const trips = tripIds.length
    ? await tx.select().from(receiptTrip).where(and(eq(receiptTrip.ownerId, ownerId), inArray(receiptTrip.id, tripIds))).orderBy(asc(receiptTrip.id)).for("update")
    : [];
  const count = receipts.length + trips.length;
  if (count === 0 || receipts.length !== receiptIds.length || trips.length !== tripIds.length) return { refused: "gone" };

  if ([...receipts, ...trips].some((r) => r.state !== "to_hand_in")) {
    const again = await sameHandIn(tx, ownerId, receiptIds, tripIds);
    return again ?? { refused: "handed" };
  }

  const rates = await listRates(tx);
  const receiptRows = await receiptViews(tx, receipts, new Map());
  const tripRows = trips.map((t) => tripView(t, rateForDate(rates, t.date)?.rate ?? null, new Map()));
  if (receiptRows.some((r) => r.problem && !(options.noAccount && r.problem === "account")) || tripRows.some((t) => t.problem)) return { refused: "not_ready" };
  const totals = handInTotals(receiptRows, tripRows);
  if (totals.totalCents !== input.totalCents) return { refused: "changed" };

  const handInId = options.emailed?.id ?? uuidv7();
  await tx.insert(receiptHandIn).values({ id: handInId, ownerId, handedInAt: now, handedInBy: options.handedInBy ?? null, emailedAt: options.emailed ? now : null });
  await tx.insert(receiptHandInItem).values([
    ...receiptRows.map((r) => ({ id: uuidv7(), handInId, ownerId, receiptId: r.id })),
    ...tripRows.map((t) => ({ id: uuidv7(), handInId, ownerId, tripId: t.id, rate: t.rate })),
  ]);
  const set = { state: "handed_in" as const, handedInAt: now, updatedAt: now };
  if (receiptIds.length) await tx.update(receipt).set(set).where(inArray(receipt.id, receiptIds));
  if (tripIds.length) await tx.update(receiptTrip).set(set).where(inArray(receiptTrip.id, tripIds));
  return { handInId, count, totalCents: totals.totalCents };
}

/** The open hand-in that holds exactly these, if there is one. */
async function sameHandIn(tx: Tx, ownerId: string, receiptIds: string[], tripIds: string[]): Promise<HandInResult | null> {
  const open = await tx.select({ id: receiptHandIn.id }).from(receiptHandIn).where(and(eq(receiptHandIn.ownerId, ownerId), eq(receiptHandIn.state, "open")));
  if (!open.length) return null;
  const items = await heldItems(tx, open.map((h) => h.id));
  const wanted = [...receiptIds, ...tripIds].sort().join();
  for (const h of open) {
    const mine = items.filter((i) => i.item.handInId === h.id);
    if (mine.map((i) => (i.item.receiptId ?? i.item.tripId)!).sort().join() !== wanted) continue;
    const content = await contentOf(tx, mine);
    return { handInId: h.id, count: mine.length, totalCents: handInTotals(content.receipts, content.trips).totalCents };
  }
  return null;
}

/** What these hand-ins hold now (not sent back, not taken back). */
async function heldItems(db: Db | Tx, handInIds: string[]) {
  if (!handInIds.length) return [];
  return db
    .select({ item: receiptHandInItem, receipt, trip: receiptTrip })
    .from(receiptHandInItem)
    .leftJoin(receipt, eq(receipt.id, receiptHandInItem.receiptId))
    .leftJoin(receiptTrip, eq(receiptTrip.id, receiptHandInItem.tripId))
    .where(and(inArray(receiptHandInItem.handInId, handInIds), isNull(receiptHandInItem.releasedAt)));
}

/** How many hand-ins `readHandIns` lists as open: those still holding something. */
export async function countOpenHandIns(db: Db | Tx): Promise<number> {
  const open = await db.select({ id: receiptHandIn.id }).from(receiptHandIn).where(eq(receiptHandIn.state, "open"));
  const held = await heldItems(db, open.map((h) => h.id));
  return new Set(held.map((h) => h.item.handInId)).size;
}

type Held = Awaited<ReturnType<typeof heldItems>>;

export type HandInContent = {
  receipts: (HandInReceipt & { itemId: string })[];
  trips: (HandInTrip & { itemId: string })[];
};

async function contentOf(db: Db | Tx, held: Held): Promise<HandInContent> {
  const rows = held.flatMap((h) => (h.receipt ? [h.receipt] : [])).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.id.localeCompare(b.id));
  const receipts = await receiptViews(db, rows, new Map());
  const itemOf = new Map(held.map((h) => [(h.item.receiptId ?? h.item.tripId)!, h.item.id]));
  const trips = held
    .flatMap((h) => (h.trip ? [tripView(h.trip, h.item.rate, new Map())] : []))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return { receipts: receipts.map((r) => ({ ...r, itemId: itemOf.get(r.id)! })), trips: trips.map((t) => ({ ...t, itemId: itemOf.get(t.id)! })) };
}

export type HandInSummary = {
  id: string;
  ownerId: string;
  ownerName: string;
  /** Story 19.9: false once the owner has been deactivated. */
  ownerActive: boolean;
  /** Story 19.9: who handed it in for the owner; null when the owner did. */
  handedInBy: string | null;
  handedInByName: string | null;
  handedInAt: Date;
  state: HandInState;
  finishedAt: Date | null;
  finishedBy: string | null;
  finishedByName: string | null;
  /** Finance has sent something back or marked it paid back, so it can no longer be taken back. */
  acted: boolean;
  /** Story 21.11: its PDF was emailed, which undoing does not take back. */
  emailed: boolean;
  content: HandInContent;
};

/** Hand-ins that still hold something, or were sent back from. Newest first. */
export async function readHandIns(db: Db | Tx, where: { id?: string; ownerId?: string; state?: HandInState }): Promise<HandInSummary[]> {
  const rows = await db
    .select({ handIn: receiptHandIn, ownerName: user.name, ownerActive: user.active })
    .from(receiptHandIn)
    .innerJoin(user, eq(user.id, receiptHandIn.ownerId))
    .where(
      and(
        ne(receiptHandIn.state, "taken_back"),
        where.id ? eq(receiptHandIn.id, where.id) : undefined,
        where.ownerId ? eq(receiptHandIn.ownerId, where.ownerId) : undefined,
        where.state ? eq(receiptHandIn.state, where.state) : undefined,
      ),
    )
    .orderBy(desc(receiptHandIn.handedInAt), desc(receiptHandIn.id));
  const ids = rows.map((r) => r.handIn.id);
  const held = await heldItems(db, ids);
  const sentBack = ids.length ? await db.select({ handInId: receiptHandInItem.handInId, at: receiptHandInItem.sentBackAt }).from(receiptHandInItem).where(inArray(receiptHandInItem.handInId, ids)) : [];
  const finishers = rows.flatMap((r) => [r.handIn.finishedBy, r.handIn.handedInBy].filter((id): id is string => id !== null));
  const names = finishers.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, finishers)) : [];
  const out: HandInSummary[] = [];
  const nameOf = (id: string | null) => names.find((n) => n.id === id)?.name ?? null;
  for (const { handIn, ownerName, ownerActive } of rows) {
    const mine = held.filter((h) => h.item.handInId === handIn.id);
    if (!mine.length) continue; // Everything in it was sent back.
    out.push({
      id: handIn.id,
      ownerId: handIn.ownerId,
      ownerName,
      ownerActive,
      handedInBy: handIn.handedInBy,
      handedInByName: nameOf(handIn.handedInBy),
      handedInAt: handIn.handedInAt,
      state: handIn.state,
      finishedAt: handIn.finishedAt,
      finishedBy: handIn.finishedBy,
      finishedByName: nameOf(handIn.finishedBy),
      acted: handIn.state !== "open" || sentBack.some((s) => s.handInId === handIn.id && s.at !== null),
      emailed: handIn.emailedAt !== null,
      content: await contentOf(db, mine),
    });
  }
  return out;
}

/** The hand-in, locked, with what it holds. */
async function lockHandIn(tx: Tx, id: string) {
  const [row] = await tx.select().from(receiptHandIn).where(eq(receiptHandIn.id, id)).for("update");
  if (!row) return null;
  return { row, held: await heldItems(tx, [id]) };
}

const receiptIdsOf = (held: Held) => held.flatMap((h) => (h.item.receiptId ? [h.item.receiptId] : [])).sort();
const tripIdsOf = (held: Held) => held.flatMap((h) => (h.item.tripId ? [h.item.tripId] : [])).sort();

/** The whole hand-in back to its owner, while finance has not acted on it. Taking back twice is taking back once. */
export async function takeBackTx(tx: Tx, ownerId: string, id: string, now: Date = new Date()): Promise<"ok" | "gone" | "acted"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.ownerId !== ownerId) return "gone";
  if (found.row.state === "taken_back") return "ok";
  const sentBack = await tx.select({ at: receiptHandInItem.sentBackAt }).from(receiptHandInItem).where(eq(receiptHandInItem.handInId, id));
  if (found.row.state !== "open" || sentBack.some((s) => s.at !== null)) return "acted";
  await release(tx, found.held, now, {});
  await tx.update(receiptHandIn).set({ state: "taken_back" }).where(eq(receiptHandIn.id, id));
  return "ok";
}

/** Lets go of these and puts them back to hand in. */
async function release(tx: Tx, held: Held, now: Date, sentBack: { sentBackAt?: Date; sentBackBy?: string; sentBackNote?: string }) {
  if (!held.length) return;
  await tx
    .update(receiptHandInItem)
    .set({ releasedAt: now, ...sentBack })
    .where(inArray(receiptHandInItem.id, held.map((h) => h.item.id)));
  const set = { state: "to_hand_in" as const, handedInAt: null, finishedAt: null, updatedAt: now };
  const receipts = receiptIdsOf(held);
  const trips = tripIdsOf(held);
  if (receipts.length) await tx.update(receipt).set(set).where(inArray(receipt.id, receipts));
  if (trips.length) await tx.update(receiptTrip).set(set).where(inArray(receiptTrip.id, trips));
}

/** Who a hand-in is by, for deciding whether this finance person may act on it. */
export type HandInWho = { ownerId: string; handedInBy: string | null };

/** Own money and trips become paid back, church card receipts done. Marking twice marks once. */
export async function markPaidTx(tx: Tx, id: string, by: string, allowed: (handIn: HandInWho) => boolean, now: Date = new Date()): Promise<"ok" | "gone" | "own"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.state === "taken_back" || !found.held.length) return "gone";
  if (!allowed(found.row)) return "own";
  if (found.row.state === "finished") return "ok";
  const receipts = receiptIdsOf(found.held);
  const trips = tripIdsOf(found.held);
  const set = { finishedAt: now, updatedAt: now };
  if (receipts.length) {
    await tx.update(receipt).set({ ...set, state: "paid_back" }).where(and(inArray(receipt.id, receipts), eq(receipt.paidBy, "own")));
    await tx.update(receipt).set({ ...set, state: "done" }).where(and(inArray(receipt.id, receipts), eq(receipt.paidBy, "church_card")));
  }
  if (trips.length) await tx.update(receiptTrip).set({ ...set, state: "paid_back" }).where(inArray(receiptTrip.id, trips));
  await tx.update(receiptHandIn).set({ state: "finished", finishedAt: now, finishedBy: by }).where(eq(receiptHandIn.id, id));
  return "ok";
}

export async function undoPaidTx(tx: Tx, id: string, allowed: (handIn: HandInWho) => boolean, now: Date = new Date()): Promise<"ok" | "gone" | "own"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.state === "taken_back" || !found.held.length) return "gone";
  if (!allowed(found.row)) return "own";
  if (found.row.state === "open") return "ok";
  const set = { state: "handed_in" as const, finishedAt: null, updatedAt: now };
  const receipts = receiptIdsOf(found.held);
  const trips = tripIdsOf(found.held);
  if (receipts.length) await tx.update(receipt).set(set).where(inArray(receipt.id, receipts));
  if (trips.length) await tx.update(receiptTrip).set(set).where(inArray(receiptTrip.id, trips));
  await tx.update(receiptHandIn).set({ state: "open", finishedAt: null, finishedBy: null }).where(eq(receiptHandIn.id, id));
  return "ok";
}

/** One receipt or trip back to its owner with a note; the rest stays. */
export async function sendBackTx(tx: Tx, id: string, itemId: string, by: string, note: string, allowed: (handIn: HandInWho) => boolean, now: Date = new Date()): Promise<"ok" | "gone" | "own" | "finished"> {
  const found = await lockHandIn(tx, id);
  if (!found || found.row.state === "taken_back") return "gone";
  if (!allowed(found.row)) return "own";
  if (found.row.state !== "open") return "finished";
  const one = found.held.filter((h) => h.item.id === itemId);
  if (!one.length) return "gone";
  await release(tx, one, now, { sentBackAt: now, sentBackBy: by, sentBackNote: note });
  return "ok";
}

// --- One handed-in thing by itself (story 21.12) ----------------------------------

export type Kind = "receipt" | "trip";

/**
 * The hand-in that holds one of the owner's receipts or trips, locked before the thing itself is, as taking back does,
 * so the two can't cross. The caller locks the thing next and then asks `heldItemTx`. Null when nothing holds it.
 */
export async function lockHandInOfTx(tx: Tx, ownerId: string, kind: Kind, id: string): Promise<string | null> {
  const item = await heldItemTx(tx, ownerId, kind, id);
  if (item) await tx.select({ id: receiptHandIn.id }).from(receiptHandIn).where(eq(receiptHandIn.id, item.handInId)).for("update");
  return item?.handInId ?? null;
}

/** The row by which a hand-in holds it now. */
export async function heldItemTx(db: Db | Tx, ownerId: string, kind: Kind, id: string) {
  const column = kind === "receipt" ? receiptHandInItem.receiptId : receiptHandInItem.tripId;
  const [item] = await db
    .select({ id: receiptHandInItem.id, handInId: receiptHandInItem.handInId })
    .from(receiptHandInItem)
    .where(and(eq(column, id), eq(receiptHandInItem.ownerId, ownerId), isNull(receiptHandInItem.releasedAt)));
  return item ?? null;
}

/** After its last thing has left, an open hand-in is as if taken back. One that was sent back from stays as it is. */
export async function closeIfEmptyTx(tx: Tx, handInId: string): Promise<void> {
  const rows = await tx.select({ releasedAt: receiptHandInItem.releasedAt, sentBackAt: receiptHandInItem.sentBackAt }).from(receiptHandInItem).where(eq(receiptHandInItem.handInId, handInId));
  if (rows.some((r) => r.releasedAt === null || r.sentBackAt !== null)) return;
  await tx.update(receiptHandIn).set({ state: "taken_back" }).where(and(eq(receiptHandIn.id, handInId), eq(receiptHandIn.state, "open")));
}

/**
 * Puts one receipt or trip back to hand in, and leaves the rest of its hand-in alone. The caller has locked the hand-in
 * and then the thing. One with no hand-in (moved from the old app) only changes state.
 */
export async function putBackTx(tx: Tx, ownerId: string, kind: Kind, id: string, now: Date = new Date()): Promise<string | null> {
  const item = await heldItemTx(tx, ownerId, kind, id);
  if (item) await tx.update(receiptHandInItem).set({ releasedAt: now }).where(eq(receiptHandInItem.id, item.id));
  const table = kind === "receipt" ? receipt : receiptTrip;
  await tx.update(table).set({ state: "to_hand_in", handedInAt: null, finishedAt: null, updatedAt: now }).where(and(eq(table.id, id), eq(table.ownerId, ownerId)));
  if (item) await closeIfEmptyTx(tx, item.handInId);
  return item?.handInId ?? null;
}
