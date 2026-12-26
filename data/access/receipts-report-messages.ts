/** What each emailed report says and holds: receipts, or a period's mileage. */

import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { fail, type ActionResult } from "@/data/core/result";
import { handInTx, readHandIns, toHandIn } from "@/data/receipts/hand-in";
import { handInTotals, many } from "@/data/receipts/hand-in-model";
import { mileagePdf } from "@/data/receipts/mileage-report";
import { formatCents } from "@/data/receipts/money";
import { base64Within, buildPacket } from "@/data/receipts/packet";
import { datesLabel, periodLabel } from "@/data/receipts/periods";
import type { Actor, UserActor } from "./index";
import { idList, REFUSED, withFiles } from "./receipts-hand-in";
import { CHANGED, handInTrips, reportSchema, seenTrips } from "./receipts-report-mileage";
import { emailReport, EMAIL_PDF_BYTES, type Emailed } from "./receipts-report-send";

const who = (actor: UserActor) => (actor.name || actor.email).replace(/\s+/g, " ").trim();

const emailReceiptsSchema = z.object({
  key: z.uuid(),
  receiptIds: idList.min(1),
  totalCents: z.number().int(),
  summary: z.boolean(),
  order: z.enum(["date", "account"]),
  mark: z.boolean(),
});
export type EmailReceiptsRequest = z.infer<typeof emailReceiptsSchema>;

/** Emails the PDF of these receipts, then hands them in. */
export async function emailReceipts(actor: Actor | null, input: unknown): Promise<ActionResult<Emailed>> {
  const parsed = emailReceiptsSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "Tick at least one thing to hand in.");
  const { key, summary, order, mark, totalCents } = parsed.data;
  const ids = new Set(parsed.data.receiptIds);
  const at = new Date();

  return emailReport(actor, key, {
    count: ids.size,
    load: async (tx, a, after) => {
      const held = async () => (await readHandIns(tx, { ownerId: a.userId, state: "open" })).flatMap((h) => h.content.receipts).filter((r) => ids.has(r.id));
      const found = after ? await held() : (await toHandIn(tx, a.userId)).receipts.filter((r) => ids.has(r.id));
      if (found.length !== ids.size) return { refused: (after ? 0 : (await held()).length) ? REFUSED.handed! : REFUSED.gone! };
      const receipts = await withFiles(tx, found);
      if (receipts.some((r) => r.problem === "check")) return { refused: REFUSED.not_ready! };
      const total = handInTotals(receipts, []).totalCents;
      if (total !== totalCents) return { refused: CHANGED };
      const n = receipts.length;
      const name = who(a);
      return {
        kind: "receipts",
        count: n,
        subject: `Expense report from ${name}: ${many(n, "expense")}, ${formatCents(total)}`,
        text: `${name} sent an expense report with ${many(n, "receipt")} totaling ${formatCents(total)} (${datesLabel(receipts.flatMap((r) => (r.date ? [r.date] : [])))}).\n\nThe receipts are in the attached PDF. Reply to this email to reach ${name}.`,
        filename: `receipts-${churchDate(at)}.pdf`,
        print: JSON.stringify(receipts.map((r) => [r.id, r.vendor, r.date, r.cents, r.paidBy, r.purpose, r.accounts, r.files]).sort()),
        pdf: async () => base64Within(await buildPacket({ personName: a.name, receipts, trips: [], summary, order, generatedAt: at, mostBytes: EMAIL_PDF_BYTES, asBefore: true }), EMAIL_PDF_BYTES),
      };
    },
    mark: mark
      ? (tx, a) => handInTx(tx, a.userId, { receiptIds: [...ids], tripIds: [], totalCents }, new Date(), { emailed: { id: key }, noAccount: true })
      : null,
  });
}

const emailMileageSchema = reportSchema.extend({ key: z.uuid() });

/** Emails the period's mileage report, then hands in its trips. */
export async function emailMileage(actor: Actor | null, input: unknown): Promise<ActionResult<Emailed>> {
  const parsed = emailMileageSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "No trips in this period.");
  const { key, ...period } = parsed.data;
  const at = new Date();
  return emailReport(actor, key, {
    count: new Set(period.tripIds).size,
    load: async (tx, a) => {
      const trips = await seenTrips(tx, a.userId, period);
      if (!trips) return { refused: CHANGED };
      const name = who(a);
      const label = periodLabel(period);
      return {
        kind: "mileage",
        count: trips.length,
        subject: `Mileage report from ${name}: ${label}`,
        text: `${name} sent a mileage report for ${label} (${many(trips.length, "trip")}). The trips, miles and reimbursement are in the attached PDF.\n\nReply to this email to reach ${name}.`,
        filename: `mileage-report-${churchDate(at)}.pdf`,
        print: JSON.stringify(trips.map((t) => [t.id, t.date, t.miles, t.roundTrip, t.purpose, t.from, t.to, t.rate])),
        pdf: async () => {
          const bytes = await mileagePdf({ personName: a.name, period: label, trips, generatedAt: at });
          return bytes.byteLength > EMAIL_PDF_BYTES ? null : [Buffer.from(bytes).toString("base64")];
        },
      };
    },
    mark: async (tx, a) => {
      const trips = await seenTrips(tx, a.userId, period);
      return trips ? handInTrips(tx, a.userId, trips, { id: key }) : { refused: "changed" };
    },
  });
}
