/** Mileage rates, and the reminder to check them against the IRS. */

import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { type ActionResult } from "@/data/core/result";
import { can } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { formatRate, isDate, parseRateX10000, rateReminder, type Rate } from "@/data/receipts/mileage";
import { RATE_CHECK_MONTHS } from "@/data/receipts/model";
import { listRates, saveRateTx } from "@/data/receipts/rates";
import { readReceiptSettings, saveReceiptSettingsTx, type ReceiptSettings } from "@/data/receipts/settings";
import { type Actor, type UserActor } from "./index";
import { othersUseReceipts } from "./receipts-finance";
import { assertReceiptsSetup, attempt, badField, change, parse, PERMISSION, SetupRefusal } from "./receipts-setup-change";
import { idField } from "./receipts-setup-fields";

export const RATE_GONE = "This rate isn't there any more. Reload the page.";

export type MileageSetup = Pick<ReceiptSettings, "rateCheckedOn" | "rateCheckMonths"> & { rates: Rate[] };

export async function getMileageSetup(actor: Actor | null): Promise<MileageSetup> {
  await assertReceiptsSetup(actor);
  const db = getDb();
  const [{ rateCheckedOn, rateCheckMonths }, rates] = await Promise.all([readReceiptSettings(db), listRates(db)]);
  return { rateCheckedOn, rateCheckMonths, rates };
}

/** Whether to ask on Home if the mileage rate is still the IRS rate: only once someone besides the admins has receipts. */
export async function isRateCheckDue(actor: UserActor, now: Date = new Date()): Promise<boolean> {
  if (!can(actor, PERMISSION)) return false;
  const db = getDb();
  if (!(await othersUseReceipts(db))) return false;
  const settings = await readReceiptSettings(db);
  return rateReminder(settings.rateCheckedOn, (await listRates(db)).length > 0, churchDate(now), settings.rateCheckMonths).due;
}

const rateSchema = z.object({ from: z.string(), to: z.string(), rate: z.string() });

/** Adds a rate, or changes the one with `id`. Saving one that covers today or later also counts as having checked it. */
export async function saveMileageRate(actor: Actor | null, id: string | null, raw: unknown, now: Date = new Date()): Promise<ActionResult<{ rateId: string }>> {
  const action = id === null ? "receipt_rate.added" : "receipt_rate.changed";
  return attempt(actor, action, "receipt_mileage_rate", async () => {
    const input = parse(rateSchema, raw);
    const rate = parseRateX10000(input.rate);
    if (rate === null) throw badField("rate", "Enter the rate in dollars a mile, like 0.70 or 0.655.");
    if (!isDate(input.from)) throw badField("from", "Enter the date the rate starts.");
    const to = input.to || null;
    if (to !== null && !isDate(to)) throw badField("to", "The end date isn't a real date.");
    if (to !== null && to < input.from) throw badField("to", "The end date is before the start date.");
    if (id !== null && !idField.safeParse(id).success) throw new SetupRefusal("not_found", RATE_GONE);
    return change(
      actor,
      action,
      "receipt_mileage_rate",
      async (tx, a) => {
        const saved = await saveRateTx(tx, id, { from: input.from, to, rate });
        if ("missing" in saved) throw new SetupRefusal("not_found", RATE_GONE);
        if ("overlaps" in saved) {
          const o = saved.overlaps;
          throw badField("from", `That overlaps the rate of $${formatRate(o.rate)} (${o.startsOn} to ${o.endsOn ?? "no end"}). Change that one first.`);
        }
        const today = churchDate(now);
        if (to === null || to >= today) await saveReceiptSettingsTx(tx, { rateCheckedOn: today }, a.userId);
        return { rateId: saved.id };
      },
      (r) => ({ id: r.rateId }),
    );
  });
}

/** "Still correct": the rate was checked against the IRS today. */
export async function confirmMileageRate(actor: Actor | null, now: Date = new Date()): Promise<ActionResult<{ checkedOn: string }>> {
  return attempt(actor, "receipt_rate.checked", "receipt_setup", () =>
    change(actor, "receipt_rate.checked", "receipt_setup", async (tx, a) => {
      const checkedOn = churchDate(now);
      await saveReceiptSettingsTx(tx, { rateCheckedOn: checkedOn }, a.userId);
      return { checkedOn };
    }),
  );
}

export async function setRateCheckMonths(actor: Actor | null, raw: unknown): Promise<ActionResult<{ months: number }>> {
  return attempt(actor, "receipt_rate.schedule_set", "receipt_setup", async () => {
    const months = parse(
      z.number().refine((n) => (RATE_CHECK_MONTHS as readonly number[]).includes(n), { error: "Choose 1, 3 or 6 months." }),
      raw,
    );
    return change(
      actor,
      "receipt_rate.schedule_set",
      "receipt_setup",
      async (tx, a) => {
        await saveReceiptSettingsTx(tx, { rateCheckMonths: months }, a.userId);
        return { months };
      },
      (r) => ({ details: { months: r.months } }),
    );
  });
}
