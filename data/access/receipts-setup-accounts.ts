/** The accounts in a year's chart: reading them, adding, renaming and retiring. */

import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { type ActionResult } from "@/data/core/result";
import { getDb } from "@/data/platform/db";
import { addAccountTx, listAccounts, listChartYears, renameAccountTx, setRetiredTx, type Account, type ChartYear } from "@/data/receipts/accounts";
import { pickChartYear } from "@/data/receipts/chart-year";
import { ACCOUNT_GROUP_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NUMBER, ACCOUNT_NUMBER_MAX } from "@/data/receipts/model";
import { type Actor } from "./index";
import { assertReceiptsSetup, attempt, badField, change, parse, SetupRefusal } from "./receipts-setup-change";
import { idField, yearField } from "./receipts-setup-fields";

export const ACCOUNT_GONE = "This account isn't there any more. Reload the page.";

export type ReceiptAccounts = {
  years: ChartYear[];
  /** The year shown: the one asked for, or the one today's receipts use. Null before there is any. */
  year: number | null;
  accounts: Account[];
};

export async function getReceiptAccounts(actor: Actor | null, year?: number, now: Date = new Date()): Promise<ReceiptAccounts> {
  await assertReceiptsSetup(actor);
  const db = getDb();
  const years = await listChartYears(db);
  const all = years.map((y) => y.year);
  const shown = year !== undefined && all.includes(year) ? year : pickChartYear(all, Number(churchDate(now).slice(0, 4)));
  return { years, year: shown, accounts: shown === null ? [] : await listAccounts(db, shown) };
}

const nameField = z.string().trim().min(1, { error: "Enter a name." }).max(ACCOUNT_NAME_MAX, { error: "That name is too long." });
const groupField = z
  .string()
  .trim()
  .max(ACCOUNT_GROUP_MAX, { error: "That group is too long." })
  .transform((s) => s || null);
const numberField = z.string().trim().max(ACCOUNT_NUMBER_MAX, { error: "That number is too long." }).regex(ACCOUNT_NUMBER, { error: "Enter a number, like 5050 or 5050.1." });
const accountSchema = z.object({ year: yearField, number: numberField, name: nameField, group: groupField });

export async function addAccount(actor: Actor | null, raw: unknown): Promise<ActionResult<{ accountId: string }>> {
  return attempt(actor, "receipt_account.added", "receipt_account", async () => {
    const input = parse(accountSchema, raw);
    const taken = () => badField("number", `Account ${input.number} is already in the ${input.year} chart.`);
    return change(
      actor,
      "receipt_account.added",
      "receipt_account",
      async (tx) => {
        const made = await addAccountTx(tx, input.year, input);
        if ("duplicate" in made) throw taken();
        if ("missing" in made) throw new SetupRefusal("not_found", `There is no ${input.year} chart.`);
        return { accountId: made.id, year: input.year };
      },
      (r) => ({ id: r.accountId, details: { year: r.year } }),
    );
  });
}

export async function renameAccount(actor: Actor | null, id: string, raw: unknown): Promise<ActionResult<{ accountId: string }>> {
  return attempt(actor, "receipt_account.renamed", "receipt_account", async () => {
    const input = parse(z.object({ name: nameField, group: groupField }), raw);
    if (!idField.safeParse(id).success) throw new SetupRefusal("not_found", ACCOUNT_GONE);
    return change(
      actor,
      "receipt_account.renamed",
      "receipt_account",
      async (tx) => {
        if (!(await renameAccountTx(tx, id, input))) throw new SetupRefusal("not_found", ACCOUNT_GONE);
        return { accountId: id };
      },
      () => ({ id }),
    );
  });
}

export async function setAccountRetired(actor: Actor | null, id: string, retired: unknown): Promise<ActionResult<{ accountId: string }>> {
  const action = retired === true ? "receipt_account.retired" : "receipt_account.brought_back";
  return attempt(actor, action, "receipt_account", async () => {
    const on = parse(z.boolean(), retired);
    if (!idField.safeParse(id).success) throw new SetupRefusal("not_found", ACCOUNT_GONE);
    return change(
      actor,
      action,
      "receipt_account",
      async (tx) => {
        if (!(await setRetiredTx(tx, id, on))) throw new SetupRefusal("not_found", ACCOUNT_GONE);
        return { accountId: id };
      },
      () => ({ id }),
    );
  });
}
