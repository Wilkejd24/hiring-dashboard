import { and, eq, inArray, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { user } from "@/src/core/schema";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { receiptsOpenFor, type Permission } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import { getFileStore } from "@/src/platform/files";
import { listAccounts, listChartYears, type Account } from "@/src/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/src/receipts/chart-year";
import { countOpenHandIns, countSentBack, handInTx, markPaidTx, owedCents, readHandIns, sendBackTx, takeBackTx, toHandIn, listedReceipts, undoPaidTx, notesFor, type HandInSummary, type HandInWho } from "@/src/receipts/hand-in";
import { handInTotals, NOTE_MAX, type HandInReceipt, type HandInTrip } from "@/src/receipts/hand-in-model";
import { printKeyOf } from "@/src/receipts/model";
import type { PacketFile } from "@/src/receipts/packet";
import type { SheetGroup } from "@/src/receipts/spreadsheet";
import { receipt, receiptAccountChoice, receiptFile, receiptHandIn, receiptHandInItem, receiptSplit } from "@/src/receipts/schema";
import { readReceiptSettings } from "@/src/receipts/settings";
import { withAccess, withCountAccess, type Actor, type UserActor } from "./index";
import { financeInUseTx } from "./receipts-finance";

/**
 * Handing in and Finance through the data access layer (story 21.4).
 * - One's own (`receipts.use`): the owner is the signed-in person, never taken from the request.
 * - Finance (`receipts.finance`): only what a hand-in holds now, never a draft and nothing sent or taken back.
 *   Nobody finishes their own hand-in unless nobody else has finance access. The same goes for one they handed in
 *   for someone who left (story 19.9, ./leaving): they made the claim, so someone else pays it.
 * A module closed to the person answers as if there were nothing. Events hold ids and counts only.
 */

export type { HandInSummary };

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const openTx = async (tx: Tx, actor: UserActor) => receiptsOpenFor((await readReceiptSettings(tx)).openTo, actor);

/** One recorded read or change of receipts. A module closed to the person answers null. */
export function run<T>(actor: Actor | null, permission: Permission, action: string, id: string | null, work: (tx: Tx, actor: UserActor) => Promise<T | null>, details?: (result: NonNullable<T>) => Record<string, unknown>) {
  return withAccess<T | null>(
    actor,
    {
      permission,
      action,
      allowedAction: (r) => ((r as { ok?: boolean }).ok === false ? `${action}_refused` : action),
      record: { type: "receipt_hand_in", id },
      details: (r) => (details ? details(r as NonNullable<T>) : {}),
    },
    async (tx, a) => ((await openTx(tx, a)) ? work(tx, a) : null),
  );
}

export const CLOSED = "Receipts isn't available.";
export const HAND_IN_GONE = "This hand-in isn't there any more. Reload the page.";

// --- One's own ------------------------------------------------------------------

export type HandInSummaryLine = {
  /** Everything saved and not handed in, ready or not. Drafts are counted under `check`. */
  count: number;
  cents: number;
  receipts: number;
  /** The receipts' part and the trips' part of `cents` (story 21.11: each has its own bar). */
  receiptCents: number;
  tripCents: number;
  needs: { check: number; account: number; rate: number };
  /** Own money handed in and not yet paid back. */
  owed: number;
  /** Sent back by finance and not handed in since. */
  sentBack: { id: string; kind: "receipt" | "trip"; note: string }[];
  /** Story 21.12, only when `glance` was asked for: what still needs checking, and the latest saved receipts. */
  check: GlanceReceipt[];
  latest: GlanceReceipt[];
};

export type GlanceReceipt = { id: string; vendor: string; date: string | null; cents: number | null };
const GLANCE = 3;

/** For the dark bar and, with `glance`, the Home card. Null when the module is closed to the person. */
export async function getHandInSummary(actor: Actor | null, { glance = false } = {}): Promise<HandInSummaryLine | null> {
  return run(actor, "receipts.use", "receipt.hand_in_summary_viewed", null, async (tx, a) => {
    const { receipts, trips, all } = await toHandIn(tx, a.userId, glance);
    const few = (draft: boolean) =>
      glance
        ? all
            .filter((r) => r.draft === draft)
            .slice(0, GLANCE)
            .map((r) => ({ id: r.id, vendor: r.vendor, date: r.date, cents: r.totalCents }))
        : [];
    const saved = receipts.filter((r) => r.problem !== "check");
    const totals = handInTotals(saved, trips);
    return {
      count: totals.count,
      cents: totals.totalCents,
      receipts: saved.length,
      receiptCents: totals.ownCents + totals.cardCents,
      tripCents: totals.mileageCents,
      needs: {
        check: receipts.length - saved.length,
        account: saved.filter((r) => r.problem === "account").length,
        rate: trips.filter((t) => t.problem).length,
      },
      owed: await owedCents(tx, a.userId),
      check: few(true),
      latest: few(false),
      sentBack: [
        ...receipts.filter((r) => r.note).map((r) => ({ id: r.id, kind: "receipt" as const, note: r.note! })),
        ...trips.filter((t) => t.note).map((t) => ({ id: t.id, kind: "trip" as const, note: t.note! })),
      ],
    };
  });
}

export type HandInScreen = {
  receipts: HandInReceipt[];
  trips: HandInTrip[];
  /** Hand-ins waiting for finance, newest first. */
  waiting: HandInSummary[];
  years: number[];
  accounts: Account[];
};

export async function getHandInScreen(actor: Actor | null): Promise<HandInScreen | null> {
  return run(
    actor,
    "receipts.use",
    "receipt.hand_in_viewed",
    null,
    async (tx, a) => {
      const years = (await listChartYears(tx)).map((y) => y.year);
      const accounts: Account[] = [];
      for (const year of years) accounts.push(...(await listAccounts(tx, year)));
      const { receipts, trips } = await toHandIn(tx, a.userId);
      return { receipts, trips, waiting: await readHandIns(tx, { ownerId: a.userId, state: "open" }), years, accounts };
    },
    (r) => ({ count: r.receipts.length + r.trips.length }),
  );
}

/** When each of one's own handed-in or finished receipts and trips was handed in, and why any was sent back. */
export async function getMyNotes(actor: Actor | null): Promise<Record<string, string>> {
  return (await run(actor, "receipts.use", "receipt.notes_viewed", null, async (tx, a) => Object.fromEntries(await notesFor(tx, a.userId)))) ?? {};
}

export const idList = z.array(z.uuid()).max(500);
const handInSchema = z.object({ receiptIds: idList, tripIds: idList, totalCents: z.number().int(), asBefore: z.boolean().default(false) });

export const FINANCE_NOW = "Finance is in use now. Reload the page.";
export const REFUSED: Record<string, string> = {
  gone: "Something ticked isn't there any more. Reload the page.",
  handed: "Some of these were already handed in. Reload the page.",
  not_ready: "Something ticked isn't ready yet. Reload the page.",
  changed: "Something changed since this page loaded. Check the total and hand in again.",
};

/** `asBefore` comes from the screen without Finance (story 21.11). `unprinted` is how many receipts have a file the PDF can't show. */
export type HandedIn = { handInId: string; count: number; totalCents: number; unprinted: number };

export async function handIn(actor: Actor | null, input: unknown): Promise<ActionResult<HandedIn>> {
  const parsed = handInSchema.safeParse(input);
  if (!parsed.success || parsed.data.receiptIds.length + parsed.data.tripIds.length === 0) return fail("invalid", "Tick at least one thing to hand in.");
  const done = await run<ActionResult<HandedIn>>(
    actor,
    "receipts.use",
    "receipt_hand_in.made",
    null,
    async (tx, a) => {
      const finance = await financeInUseTx(tx);
      if (finance && parsed.data.asBefore) return fail("finance", FINANCE_NOW);
      const result = await handInTx(tx, a.userId, parsed.data, new Date(), { noAccount: !finance });
      if ("refused" in result) return fail(result.refused, REFUSED[result.refused]!);
      const files = finance ? [] : await withFiles(tx, parsed.data.receiptIds.map((id) => ({ id })));
      return ok({ ...result, unprinted: files.filter((r) => r.files.some((f) => !f.load)).length });
    },
    (r) => (r.ok ? { count: r.data.count, handInId: r.data.handInId } : { reason: r.error.code }),
  );
  return done ?? fail("not_found", CLOSED);
}

export async function takeBack(actor: Actor | null, id: string): Promise<ActionResult<{ id: string }>> {
  if (!isId(id)) return fail("not_found", HAND_IN_GONE);
  const done = await run<ActionResult<{ id: string }>>(actor, "receipts.use", "receipt_hand_in.taken_back", id, async (tx, a) => {
    const result = await takeBackTx(tx, a.userId, id);
    if (result === "gone") return fail("not_found", HAND_IN_GONE);
    if (result !== "acted") return ok({ id });
    return fail("acted", `${(await financeInUseTx(tx)) ? "Finance has already worked on this" : "This has already been worked on"}, so it can't be undone.`);
  });
  return done ?? fail("not_found", CLOSED);
}

/** Picks the account in the row on the Hand in screen: the whole total goes to it. */
export async function setReceiptAccount(actor: Actor | null, id: string, accountId: string): Promise<ActionResult<{ id: string }>> {
  const gone = () => fail<{ id: string }>("not_found", "This receipt was not found.");
  if (!isId(id) || !isId(accountId)) return gone();
  const done = await run<ActionResult<{ id: string }>>(actor, "receipts.use", "receipt.account_picked", null, async (tx, a) => {
    const [row] = await tx.select().from(receipt).where(and(eq(receipt.id, id), eq(receipt.ownerId, a.userId))).for("update");
    if (!row) return gone();
    if (row.state !== "to_hand_in") return fail("handed_in", "This receipt has been handed in, so it cannot change.");
    if (row.draft) return fail("not_ready", "Check this receipt first.");
    const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(row.date));
    const chart = year === null ? [] : await listAccounts(tx, year);
    if (!chart.some((c) => c.id === accountId && !c.retired)) return fail("invalid", "Choose an account from the chart.");
    await tx.delete(receiptSplit).where(eq(receiptSplit.receiptId, id));
    await tx.insert(receiptSplit).values({ id: uuidv7(), receiptId: id, accountId, amountCents: row.totalCents, position: 0 });
    await tx.delete(receiptAccountChoice).where(and(eq(receiptAccountChoice.receiptId, id), eq(receiptAccountChoice.ownerId, a.userId)));
    if (row.vendorNormalized) await tx.insert(receiptAccountChoice).values({ id: uuidv7(), ownerId: a.userId, receiptId: id, vendorNormalized: row.vendorNormalized, chosenAccountId: accountId });
    await tx.update(receipt).set({ updatedAt: new Date() }).where(eq(receipt.id, id));
    return ok({ id });
  });
  return done ?? fail("not_found", CLOSED);
}

// --- Finance --------------------------------------------------------------------

/** Whether this finance person may finish a hand-in: not their own, and not one they made for someone else, unless there is nobody else to. */
async function mayFinishTx(tx: Tx, actor: UserActor) {
  const openTo = (await readReceiptSettings(tx)).openTo;
  const others = await tx.select({ id: user.id, appRole: user.appRole }).from(user).where(and(eq(user.financeAccess, true), eq(user.active, true)));
  const alone = !others.some((o) => o.id !== actor.userId && receiptsOpenFor(openTo, { appRole: o.appRole, financeAccess: true }));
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
const matches = (h: HandInSummary, search: { person?: string; year?: string }) => (!search.person || h.ownerId === search.person) && (!search.year || churchDate(h.handedInAt).startsWith(search.year));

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

/** How many hand-ins wait for finance. Null without finance access. */
export async function countWaiting(actor: Actor | null): Promise<number | null> {
  return run(actor, "receipts.finance", "receipt_hand_in.waiting_counted", null, async (tx) => (await readHandIns(tx, { state: "open" })).length);
}

/** The menu's number beside My receipts or Mileage: one's own sent back by finance. A closed module has none. */
export async function countSentBackForMenu(actor: Actor | null, kind: "receipt" | "trip"): Promise<number> {
  return withCountAccess(actor, { permission: "receipts.use", action: "receipt.sent_back_counted", record: { type: "receipt_hand_in" } }, async (tx, a) =>
    (await openTx(tx, a)) ? countSentBack(tx, a.userId, kind) : 0,
  );
}

/** The menu's number beside Finance: the hand-ins in its Waiting list. */
export async function countWaitingForMenu(actor: Actor | null): Promise<number> {
  return withCountAccess(actor, { permission: "receipts.finance", action: "receipt_hand_in.menu_counted", record: { type: "receipt_hand_in" } }, async (tx, a) =>
    (await openTx(tx, a)) ? countOpenHandIns(tx) : 0,
  );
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

// --- The PDF and the spreadsheet ------------------------------------------------

export type ExportReceipt = HandInReceipt & { files: (PacketFile & { id: string })[] };
/** `asBefore`: Finance is not in use (story 21.11). */
export type ExportData = { groups: (SheetGroup & { receipts: ExportReceipt[] })[]; asBefore?: boolean };

/** `listIds`: the receipts of a filtered list, handed in or not (story 21.12). */
export type OwnSelection = { handInId: string } | { all: true | "receipts" } | { receiptIds: string[]; tripIds: string[] } | { listIds: string[] };

const stateWords: Record<string, string> = { to_hand_in: "To hand in", open: "Handed in", finished: "Paid back or done" };

const bytesOf = async (key: string) => {
  const stored = await getFileStore().get(key);
  return stored ? new Uint8Array(await new Response(stored.body).arrayBuffer()) : null;
};

/** Each receipt's files, ready to be read one at a time after the transaction has ended. */
export async function withFiles<R extends { id: string }>(tx: Tx, receipts: R[]): Promise<(R & Pick<ExportReceipt, "files">)[]> {
  const ids = receipts.map((r) => r.id);
  const rows = ids.length ? await tx.select().from(receiptFile).where(inArray(receiptFile.receiptId, ids)).orderBy(receiptFile.position, receiptFile.createdAt) : [];
  return receipts.map((r) => ({
    ...r,
    files: rows
      .filter((f) => f.receiptId === r.id)
      .map((f) => {
        // A photo is printed from its readable copy; a JPEG with none prints as it is.
        const key = f.kind === "pdf" ? f.originalKey : (f.readableKey ?? (f.mediaType === "image/jpeg" ? f.originalKey : null));
        // Its smaller print copy when it has one (story 21.12); older photos have none, and are asked for it once.
        let print = f.kind !== "pdf" && f.readableKey ? printKeyOf(f.readableKey) : null;
        const load = async () => {
          const smaller = print ? await bytesOf(print) : null;
          if (smaller) return smaller;
          print = null;
          return bytesOf(key!);
        };
        return { id: f.id, kind: f.kind, sizeBytes: f.sizeBytes, load: key ? load : null };
      }),
  }));
}

const groupOf = async (tx: Tx, h: HandInSummary, financeInUse = true) => ({ person: h.ownerName, state: stateWords[financeInUse ? h.state : "open"]!, handedInAt: h.handedInAt, receipts: await withFiles(tx, h.content.receipts), trips: h.content.trips });

/** One's own: a hand-in, or what is ticked and ready. Changes nothing. */
export async function getMyExport(actor: Actor | null, selection: OwnSelection): Promise<ExportData | null> {
  return run(
    actor,
    "receipts.use",
    "receipt.export_made",
    null,
    async (tx, a) => {
      const finance = await financeInUseTx(tx);
      if ("handInId" in selection) {
        if (!isId(selection.handInId)) return null;
        const [found] = await readHandIns(tx, { id: selection.handInId, ownerId: a.userId });
        return found ? { groups: [await groupOf(tx, found, finance)], asBefore: !finance } : null;
      }
      if ("listIds" in selection) {
        const found = await listedReceipts(tx, a.userId, selection.listIds.filter(isId));
        const words = (state: string) => (state === "to_hand_in" ? stateWords.to_hand_in! : !finance || state === "handed_in" ? stateWords.open! : stateWords.finished!);
        const groups = [];
        for (const rows of Map.groupBy(found, (r) => `${words(r.state)}|${r.handedInAt?.toISOString() ?? ""}`).values()) {
          groups.push({ person: a.name, state: words(rows[0]!.state), handedInAt: rows[0]!.handedInAt, receipts: await withFiles(tx, rows.map((r) => r.view)), trips: [] });
        }
        return groups.length ? { groups, asBefore: !finance } : null;
      }
      const all = await toHandIn(tx, a.userId);
      const wanted = "all" in selection ? null : new Set([...selection.receiptIds, ...selection.tripIds]);
      const pick = (x: { id: string; problem: string | null }) => (wanted ? wanted.has(x.id) : !x.problem);
      const receipts = all.receipts.filter((r) => r.problem !== "check" && pick(r));
      return { groups: [{ person: a.name, state: stateWords.to_hand_in!, handedInAt: null, receipts: await withFiles(tx, receipts), trips: "all" in selection && selection.all === "receipts" ? [] : all.trips.filter(pick) }], asBefore: !finance };
    },
    (r) => ({ count: r.groups.reduce((n, g) => n + g.receipts.length + g.trips.length, 0) }),
  );
}

/** Finance: one hand-in, or every one that is waiting or finished. */
export async function getFinanceExport(actor: Actor | null, selection: { handInId: string } | { state: "open" | "finished"; person?: string; year?: string }): Promise<ExportData | null> {
  const id = "handInId" in selection && isId(selection.handInId) ? selection.handInId : null;
  return run(
    actor,
    "receipts.finance",
    "receipt_hand_in.export_made",
    id,
    async (tx) => {
      if ("handInId" in selection && !id) return null;
      const found = "state" in selection ? (await readHandIns(tx, { state: selection.state })).filter((h) => matches(h, selection)) : await readHandIns(tx, { id: id! });
      if (!found.length && id) return null;
      const groups = [];
      for (const h of found.reverse()) groups.push(await groupOf(tx, h));
      return { groups };
    },
    (r) => ({ count: r.groups.length }),
  );
}
