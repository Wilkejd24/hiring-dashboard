/** The mileage report: which trips it holds, marking them handed in and the PDF's content. */

import { eq } from "drizzle-orm";
import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { type Tx } from "@/data/platform/db";
import { handInTx, readHandIns, type HandInSummary } from "@/data/receipts/hand-in";
import { isDate, summarizeTrips } from "@/data/receipts/mileage";
import { type MileageReport } from "@/data/receipts/mileage-report";
import { datesLabel, inRange, periodLabel, type DayRange } from "@/data/receipts/periods";
import { listRates } from "@/data/receipts/rates";
import { receiptTrip } from "@/data/receipts/schema";
import { listTrips, type TripView } from "@/data/receipts/trips";
import type { Actor } from "./index";
import { financeInUseTx } from "./receipts-finance";
import { CLOSED, FINANCE_NOW, run } from "./receipts-hand-in";
import { isId } from "./receipts-hand-in-access";

const dayField = z.string().refine((d) => d === "" || isDate(d));
export const reportSchema = z.object({ from: dayField, to: dayField, tripIds: z.array(z.uuid()).min(1).max(5000), totalCents: z.number().int() });
export type MileageReportRequest = z.infer<typeof reportSchema>;

/** The period's trips, oldest first, if they are still the ones the person saw at the same total. */
export async function seenTrips(tx: Tx, ownerId: string, input: MileageReportRequest): Promise<TripView[] | null> {
  const trips = (await listTrips(tx, ownerId, await listRates(tx))).filter((t) => inRange(t.date, input)).reverse();
  const seen = new Set(input.tripIds);
  const same = trips.length === seen.size && trips.every((t) => seen.has(t.id));
  return same && totalOf(trips) === input.totalCents ? trips : null;
}
const totalOf = (trips: TripView[]) => summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate }))).cents;

/** Hands in those not handed in yet that have a rate. Null when there are none. */
export async function handInTrips(tx: Tx, ownerId: string, trips: TripView[], emailed?: { id: string }) {
  const open = trips.filter((t) => t.state === "to_hand_in" && t.rate !== null);
  if (!open.length) return { handInId: null, count: 0 };
  return handInTx(tx, ownerId, { receiptIds: [], tripIds: open.map((t) => t.id), totalCents: totalOf(open) }, new Date(), { emailed });
}

export type Marked = { handInId: string | null; marked: number; trips: number };

/** Marks the period's trips before its PDF is made (`getMileageReport` with this hand-in). */
export async function handInMileage(actor: Actor | null, input: unknown): Promise<ActionResult<Marked>> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "No trips in this period.");
  const done = await run<ActionResult<Marked>>(
    actor,
    "receipts.use",
    "receipt_hand_in.made",
    null,
    async (tx, a) => {
      if (await financeInUseTx(tx)) return fail("finance", FINANCE_NOW);
      const trips = await seenTrips(tx, a.userId, parsed.data);
      const result = trips && (await handInTrips(tx, a.userId, trips));
      if (!result || "refused" in result) return fail("changed", CHANGED);
      return ok({ handInId: result.handInId, marked: result.count, trips: trips.length });
    },
    (r) => (r.ok ? { count: r.data.marked, ...(r.data.handInId ? { handInId: r.data.handInId } : {}) } : { reason: r.error.code }),
  );
  return done ?? fail("not_found", CLOSED);
}
export const CHANGED = "Something changed since this page loaded. Check it and try again.";

/**
 * A period, or one hand-in's own trips. `made` is the hand-in the period's report was made with, or "none" when
 * everything was handed in already: a trip that came since is left out, so the PDF holds what was marked.
 */
export type MileageSelection = { handInId: string } | (DayRange & { made: string | null });

export async function getMileageReport(actor: Actor | null, selection: MileageSelection): Promise<MileageReport | null> {
  const id = "handInId" in selection ? selection.handInId : selection.made === "none" ? null : selection.made;
  if (id !== null && !isId(id)) return null;
  if (!("handInId" in selection) && ![selection.from, selection.to].every((d) => d === "" || isDate(d))) return null;
  return run<MileageReport>(
    actor,
    "receipts.use",
    "receipt_trip.report_made",
    null,
    async (tx, a) => {
      const [handIn] = id ? await readHandIns(tx, { id, ownerId: a.userId }) : [];
      if (id && !handIn) return null;
      const own = new Set(handIn?.content.trips.map((t) => t.id));
      const all = (await listTrips(tx, a.userId, await listRates(tx))).reverse();
      if ("handInId" in selection) {
        const trips = all.filter((t) => own.has(t.id));
        return trips.length ? { personName: a.name, period: datesLabel(trips.map((t) => t.date)), trips } : null;
      }
      const at = new Map((await tx.select({ id: receiptTrip.id, at: receiptTrip.handedInAt }).from(receiptTrip).where(eq(receiptTrip.ownerId, a.userId))).map((t) => [t.id, t.at]));
      const since = (t: TripView) => (t.state === "to_hand_in" ? t.rate !== null : handIn !== undefined && !own.has(t.id) && (at.get(t.id) ?? 0) > handIn.handedInAt);
      const trips = all.filter((t) => inRange(t.date, selection) && !(selection.made && since(t)));
      return trips.length ? { personName: a.name, period: periodLabel(selection), trips } : null;
    },
    (r) => ({ count: r.trips.length }),
  );
}

/** One's own hand-ins that hold only trips, newest first: the Mileage page lists them, and Hand in the rest. */
export async function getMileageHandIns(actor: Actor | null): Promise<HandInSummary[]> {
  return (await run(actor, "receipts.use", "receipt_hand_in.mileage_listed", null, async (tx, a) => (await readHandIns(tx, { ownerId: a.userId, state: "open" })).filter((h) => !h.content.receipts.length))) ?? [];
}
