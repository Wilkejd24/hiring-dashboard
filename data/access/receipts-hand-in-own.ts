/** One's own hand-ins: what is ready to hand in, handing it in and taking it back. */

import { and, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { listAccounts, listChartYears, type Account } from "@/data/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { handInTx, owedCents, readHandIns, takeBackTx, toHandIn, notesFor, type HandInSummary } from "@/data/receipts/hand-in";
import { handInTotals, type HandInReceipt, type HandInTrip } from "@/data/receipts/hand-in-model";
import { receipt, receiptAccountChoice, receiptSplit } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { financeInUseTx } from "./receipts-finance";
import { CLOSED, HAND_IN_GONE, run } from "./receipts-hand-in-access";
import { withFiles } from "./receipts-hand-in-export";
import { isId } from "@/data/core/ids";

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
