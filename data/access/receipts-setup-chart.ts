/** Starting a chart year, and importing a list of accounts into one. */

import { createHash } from "node:crypto";
import * as z from "zod";
import { isUniqueViolation } from "@/data/core/errors";
import { type ActionResult } from "@/data/core/result";
import { getDb } from "@/data/platform/db";
import { addYearTx, applyImportTx, listAccounts, listChartYears, planImport, planImportTx, retiresMostOfTheYear, type ImportPlan } from "@/data/receipts/accounts";
import { parseChart, type ParseResult } from "@/data/receipts/chart-parse";
import { ACCOUNT_GROUP_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NUMBER_MAX, IMPORT_MAX_CHARS } from "@/data/receipts/model";
import { type Actor } from "./index";
import { attempt, badField, change, parse, SetupRefusal } from "./receipts-setup-change";
import { yearField } from "./receipts-setup-fields";

export const PREVIEW_STALE = "The chart changed since the preview. Preview it again.";
export const CONFIRM_RETIRE = "This retires more than half of the year's accounts. Confirm that you mean to.";

export async function addChartYear(actor: Actor | null, raw: unknown): Promise<ActionResult<{ year: number; copied: number }>> {
  return attempt(actor, "receipt_chart_year.added", "receipt_chart_year", async () => {
    const { year, copyFrom } = parse(z.object({ year: yearField, copyFrom: yearField.nullable() }), raw);
    return change(
      actor,
      "receipt_chart_year.added",
      "receipt_chart_year",
      async (tx) => {
        const made = await addYearTx(tx, year, copyFrom);
        if ("exists" in made) throw badField("year", `There is already a ${year} chart.`);
        if ("nothing" in made) throw badField("copyFrom", `The ${copyFrom} chart has no accounts to copy.`);
        return { year, copied: made.copied };
      },
      (r) => ({ details: { year: r.year, copied: r.copied } }),
    );
  });
}

const importSchema = z.object({
  year: yearField,
  mode: z.enum(["add", "replace"]),
  text: z.string().max(IMPORT_MAX_CHARS, { error: "That list is too long." }),
  /** What the preview showed; saving refuses if it is no longer what would happen. */
  expected: z.string().optional(),
  confirmRetire: z.boolean().optional(),
});

export type ImportPreview = {
  fresh: ImportPlan["fresh"];
  renamed: ImportPlan["renamed"];
  restored: ImportPlan["restored"];
  regrouped: ImportPlan["regrouped"];
  retire: { number: string; name: string }[];
  present: number;
  duplicates: ParseResult["duplicates"];
  ignoredLines: number;
  /** Retires more than half of the year's accounts: saving asks again. */
  mostOfYear: boolean;
  fingerprint: string;
};

const fingerprint = (plan: ImportPlan) => createHash("sha256").update(JSON.stringify(plan)).digest("hex");

function preview(plan: ImportPlan, parsed: ParseResult): ImportPreview {
  return {
    fresh: plan.fresh,
    renamed: plan.renamed,
    restored: plan.restored,
    regrouped: plan.regrouped,
    retire: plan.retire.map(({ number, name }) => ({ number, name })),
    present: plan.present,
    duplicates: parsed.duplicates,
    ignoredLines: parsed.ignoredLines,
    mostOfYear: retiresMostOfTheYear(plan),
    fingerprint: fingerprint(plan),
  };
}

function readList(raw: unknown) {
  const input = parse(importSchema, raw);
  const parsed = parseChart(input.text);
  if (parsed.accounts.length === 0) throw badField("text", "No accounts found. Each line needs a number and a name.");
  if (parsed.accounts.some((a) => a.number.length > ACCOUNT_NUMBER_MAX || a.name.length > ACCOUNT_NAME_MAX || (a.group?.length ?? 0) > ACCOUNT_GROUP_MAX))
    throw badField("text", "A line in this list is too long to be an account.");
  return { input, parsed };
}

/** What an import would add, rename, restore and retire. Saves nothing. */
export async function previewImport(actor: Actor | null, raw: unknown): Promise<ActionResult<ImportPreview>> {
  return attempt(actor, "receipt_chart.imported", "receipt_chart_year", async () => {
    const { input, parsed } = readList(raw);
    const db = getDb();
    if (!(await listChartYears(db)).some((y) => y.year === input.year)) throw new SetupRefusal("not_found", `There is no ${input.year} chart.`);
    return preview(planImport(await listAccounts(db, input.year), parsed.accounts, input.mode), parsed);
  });
}

export type ImportDone = { year: number; added: number; renamed: number; restored: number; retired: number };

export async function applyImport(actor: Actor | null, raw: unknown): Promise<ActionResult<ImportDone>> {
  return attempt(actor, "receipt_chart.imported", "receipt_chart_year", async () => {
    const { input, parsed } = readList(raw);
    try {
      return await change(
        actor,
        "receipt_chart.imported",
        "receipt_chart_year",
        async (tx) => {
          const plan = await planImportTx(tx, input.year, parsed.accounts, input.mode);
          if (!plan) throw new SetupRefusal("not_found", `There is no ${input.year} chart.`);
          if (fingerprint(plan) !== input.expected) throw new SetupRefusal("stale", PREVIEW_STALE);
          if (retiresMostOfTheYear(plan) && input.confirmRetire !== true) throw new SetupRefusal("confirm_retire", CONFIRM_RETIRE);
          await applyImportTx(tx, input.year, plan);
          return { year: input.year, added: plan.fresh.length, renamed: plan.renamed.length, restored: plan.restored.length, retired: plan.retire.length };
        },
        (r) => ({ details: r }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw new SetupRefusal("stale", PREVIEW_STALE);
      throw error;
    }
  });
}
