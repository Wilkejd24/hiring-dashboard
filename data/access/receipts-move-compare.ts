/** Compares the backup's totals with what the portal now holds. */

import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { type ActionResult } from "@/data/core/result";
import { NO_DATE, oldTotals, receiptName, yearTotals, type YearTotals } from "@/data/receipts/move/mapping";
import { isEmptyDraft } from "@/data/receipts/move/wire";
import { receipt, receiptFile, receiptTrip } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { attempt, personRequest, recorded } from "./receipts-move-request";

export type PersonCompare = {
  years: { year: string; old: YearTotals; new: YearTotals }[];
  same: boolean;
  differences: string[];
  /** The moved files to open and check, by the portal's ids. */
  fileIds: string[];
};

const zero = (year: string): YearTotals => ({ year, receipts: 0, cents: 0, trips: 0, miles: 0, files: 0 });

/** The backup's rows added up beside the portal's own rows added up again. */
export async function compareMovePerson(actor: Actor | null, raw: unknown): Promise<ActionResult<PersonCompare>> {
  return attempt(actor, "receipt_move.compared", async () => {
    const { userId, person } = await personRequest(raw);
    return recorded(actor, "receipt_move.compared", { type: "receipt_person", id: userId }, async (tx) => {
      const oldReceipts = person.receipts.filter((r) => !isEmptyDraft(r));
      const receiptIds = oldReceipts.map((r) => r.id);
      const tripIds = person.trips.map((t) => t.id);
      const rows = receiptIds.length ? await tx.select().from(receipt).where(and(eq(receipt.ownerId, userId), inArray(receipt.oldId, receiptIds))) : [];
      const trips = tripIds.length ? await tx.select().from(receiptTrip).where(and(eq(receiptTrip.ownerId, userId), inArray(receiptTrip.oldId, tripIds))) : [];
      const files = rows.length
        ? await tx.select({ id: receiptFile.id, receiptId: receiptFile.receiptId }).from(receiptFile).where(and(inArray(receiptFile.receiptId, rows.map((r) => r.id)), isNotNull(receiptFile.oldId)))
        : [];
      const filesOf = new Map<string, number>();
      for (const f of files) filesOf.set(f.receiptId, (filesOf.get(f.receiptId) ?? 0) + 1);

      const before = oldTotals(person);
      const after = yearTotals(
        rows.map((r) => ({ date: r.date, cents: r.totalCents, files: filesOf.get(r.id) ?? 0 })),
        trips,
      );
      const order = [...new Set([...before, ...after].map((t) => t.year))].sort((a, b) => Number(a === NO_DATE) - Number(b === NO_DATE) || b.localeCompare(a));
      const years = order.map((year) => ({ year, old: before.find((t) => t.year === year) ?? zero(year), new: after.find((t) => t.year === year) ?? zero(year) }));

      const differences: string[] = [];
      const byOld = new Map(rows.map((r) => [r.oldId!, r]));
      for (const old of oldReceipts) {
        const now = byOld.get(old.id);
        const name = receiptName(old);
        if (!now) {
          differences.push(`${name}: not in the portal for this person.`);
          continue;
        }
        const changed = now.updatedAt.getTime() !== now.createdAt.getTime() ? " It was changed in the portal after the move." : "";
        if ((now.totalCents ?? null) !== (old.totalCents ?? null)) differences.push(`${name}: the total is not the same.${changed}`);
        if ((now.date ?? null) !== (old.date ?? null)) differences.push(`${name}: the date is not the same.${changed}`);
        if ((filesOf.get(now.id) ?? 0) < old.files.length) differences.push(`${name}: ${old.files.length - (filesOf.get(now.id) ?? 0)} of its files did not move.`);
      }
      const tripByOld = new Map(trips.map((t) => [t.oldId!, t]));
      for (const old of person.trips) {
        const now = tripByOld.get(old.id);
        if (!now) differences.push(`Trip on ${old.date}: not in the portal for this person.`);
        else if (now.miles !== old.miles || now.roundTrip !== old.roundTrip || now.date !== old.date) {
          differences.push(`Trip on ${old.date}: it is not the same${now.updatedAt.getTime() !== now.createdAt.getTime() ? ". It was changed in the portal after the move." : "."}`);
        }
      }
      const same = differences.length === 0 && years.every((y) => (["receipts", "cents", "trips", "miles", "files"] as const).every((k) => y.old[k] === y.new[k]));
      return { years, same, differences, fileIds: files.map((f) => f.id) };
    });
  });
}
