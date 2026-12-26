/** What a deactivated person left not handed in: who left something, what it is, and handing it in for them. */

import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import * as z from "zod";
import { user } from "@/data/core/schema";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { listAccounts, listChartYears, type Account } from "@/data/receipts/accounts";
import { handInTx, toHandIn } from "@/data/receipts/hand-in";
import { handInTotals, type HandInReceipt, type HandInTrip } from "@/data/receipts/hand-in-model";
import { receipt, receiptFile, receiptTrip } from "@/data/receipts/schema";
import { withAccess, type Actor } from "./index";
import { departedTx, receiptsOpenTx, receiptsPermission, readyOf, financeNow, BACK, CHANGED, CLOSED } from "./leaving-departed";
import { isId } from "./receipts-hand-in-access";

// --- Receipts and trips not handed in --------------------------------------------

export type LeftFile = { id: string; kind: "image" | "pdf"; hasReadable: boolean; mediaType: string };
export type LeftReceipt = HandInReceipt & { files: LeftFile[] };

export type Left = {
  name: string;
  receipts: number;
  trips: number;
  /** Everything with an amount, ready or not. */
  totalCents: number;
  /** What one press hands in. */
  ready: { count: number; receipts: number; trips: number; totalCents: number };
  needs: { check: number; account: number; rate: number };
  /** Null without finance access. */
  detail: { receipts: LeftReceipt[]; trips: HandInTrip[]; accounts: Account[] } | null;
};

export type LeftPerson = { id: string; name: string; receipts: number; trips: number; totalCents: number };

/** For Finance: everyone deactivated who left something not handed in, by name. Nothing is recorded when nobody did. */
export async function listLeftPeople(actor: Actor | null): Promise<LeftPerson[]> {
  const found = await withAccess<LeftPerson[] | null>(
    actor,
    { permission: "receipts.finance", action: "receipt.left_listed", record: { type: "user" }, details: (r) => ({ count: r.length }) },
    async (tx, a) => {
      if (!(await receiptsOpenTx(tx, a))) return null;
      const rows = await tx
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(
          and(
            eq(user.active, false),
            or(
              sql`exists (select 1 from ${receipt} where ${receipt.ownerId} = ${user.id} and ${receipt.state} = 'to_hand_in')`,
              sql`exists (select 1 from ${receiptTrip} where ${receiptTrip.ownerId} = ${user.id} and ${receiptTrip.state} = 'to_hand_in')`,
            ),
          ),
        )
        .orderBy(asc(user.name), asc(user.id))
        .for("share");
      const people: LeftPerson[] = [];
      for (const row of rows) {
        const all = await toHandIn(tx, row.id);
        people.push({ ...row, receipts: all.receipts.length, trips: all.trips.length, totalCents: handInTotals(all.receipts, all.trips).totalCents });
      }
      return people.length ? people : null;
    },
  );
  return found ?? [];
}

/** Null for someone active or unknown, or with Receipts closed to the reader. */
export async function getLeftReceipts(actor: Actor | null, userId: string): Promise<Left | null> {
  return withAccess<Left | null>(
    actor,
    {
      permission: receiptsPermission(actor),
      action: "receipt.left_viewed",
      record: { type: "user", id: userId },
      details: (r) => ({ count: r.receipts + r.trips, shown: r.detail ? "receipts" : "counts" }),
    },
    async (tx, a) => {
      if (!isId(userId) || !(await receiptsOpenTx(tx, a))) return null;
      const target = await departedTx(tx, userId);
      if (!target) return null;
      const { all, trips, totals } = await readyOf(tx, userId);
      let detail: Left["detail"] = null;
      if (await financeNow(tx, a.userId)) {
        const ids = all.receipts.map((r) => r.id);
        const rows = ids.length ? await tx.select().from(receiptFile).where(inArray(receiptFile.receiptId, ids)).orderBy(receiptFile.position, receiptFile.createdAt) : [];
        const accounts: Account[] = [];
        for (const { year } of await listChartYears(tx)) accounts.push(...(await listAccounts(tx, year)).filter((x) => !x.retired));
        detail = {
          receipts: all.receipts.map((r) => ({
            ...r,
            files: rows.filter((f) => f.receiptId === r.id).map((f) => ({ id: f.id, kind: f.kind, hasReadable: f.readableKey !== null, mediaType: f.mediaType })),
          })),
          trips: all.trips,
          accounts,
        };
      }
      return {
        name: target.name,
        receipts: all.receipts.length,
        trips: all.trips.length,
        totalCents: handInTotals(all.receipts, all.trips).totalCents,
        ready: { count: totals.count, receipts: totals.receipts, trips: totals.trips, totalCents: totals.totalCents },
        needs: {
          check: all.receipts.filter((r) => r.problem === "check").length,
          account: all.receipts.filter((r) => r.problem === "account").length,
          rate: all.trips.length - trips.length,
        },
        detail,
      };
    },
  );
}

const handInForSchema = z.object({ count: z.number().int().positive(), totalCents: z.number().int() });

/**
 * One ordinary hand-in in their name of everything that is ready, recording who pressed. `count` and `totalCents` are
 * what that person saw: anything else by now hands in nothing.
 */
export async function handInFor(actor: Actor | null, userId: string, input: unknown): Promise<ActionResult<{ handInId: string; count: number; totalCents: number }>> {
  type Done = ActionResult<{ handInId: string; count: number; totalCents: number }>;
  const parsed = handInForSchema.safeParse(input);
  if (!parsed.success || !isId(userId)) return fail("invalid", CHANGED);
  const done = await withAccess<Done | null>(
    actor,
    {
      permission: receiptsPermission(actor),
      action: "receipt_hand_in.made_for",
      allowedAction: (r) => (r.ok ? "receipt_hand_in.made_for" : "receipt_hand_in.made_for_refused"),
      record: { type: "receipt_hand_in", id: (r) => (r.ok ? r.data.handInId : null) },
      details: (r) => (r.ok ? { ownerId: userId, count: r.data.count } : { ownerId: userId, reason: r.error.code }),
    },
    async (tx, a) => {
      if (!(await receiptsOpenTx(tx, a))) return null;
      if (!(await departedTx(tx, userId))) return fail("active", BACK);
      const { receipts, trips, totals } = await readyOf(tx, userId);
      if (totals.count !== parsed.data.count || totals.totalCents !== parsed.data.totalCents) return fail("changed", CHANGED);
      const result = await handInTx(tx, userId, { receiptIds: receipts.map((r) => r.id), tripIds: trips.map((t) => t.id), totalCents: totals.totalCents }, new Date(), { handedInBy: a.userId });
      return "refused" in result ? fail(result.refused, CHANGED) : ok(result);
    },
  );
  return done ?? fail("not_found", CLOSED);
}
