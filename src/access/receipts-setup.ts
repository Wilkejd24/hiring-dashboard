import { createHash } from "node:crypto";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { fieldErrors, isUniqueViolation } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { can } from "@/src/identity/permissions";
import { getDb, type Tx } from "@/src/platform/db";
import { mapGet, type MapGet } from "@/src/platform/places";
import {
  addAccountTx,
  addYearTx,
  applyImportTx,
  listAccounts,
  listChartYears,
  planImport,
  planImportTx,
  renameAccountTx,
  retiresMostOfTheYear,
  setRetiredTx,
  type Account,
  type ChartYear,
  type ImportMode,
  type ImportPlan,
} from "@/src/receipts/accounts";
import { pickChartYear } from "@/src/receipts/chart-year";
import { parseChart, type ParseResult } from "@/src/receipts/chart-parse";
import { formatRate, isDate, parseRateX10000, rateReminder, type Rate } from "@/src/receipts/mileage";
import {
  ACCOUNT_GROUP_MAX,
  ACCOUNT_NAME_MAX,
  ACCOUNT_NUMBER,
  ACCOUNT_NUMBER_MAX,
  CHART_YEAR_MAX,
  CHART_YEAR_MIN,
  IMPORT_MAX_CHARS,
  RATE_CHECK_MONTHS,
  receiptsOpenTo,
  type ReceiptsOpenTo,
} from "@/src/receipts/model";
import { findPlaces, QUERY_MAX, type FoundPlace } from "@/src/receipts/places";
import { listRates, saveRateTx } from "@/src/receipts/rates";
import { takePlaceRequest } from "@/src/receipts/search-limit";
import { parseReportEmails } from "@/src/receipts/report-emails";
import { readChurchReportEmails, readReceiptSettings, saveChurchReportEmailsTx, saveReceiptSettingsTx, type ReceiptSettings } from "@/src/receipts/settings";
import { readChurchPlace, saveChurchPlaceTx, type SavedPlace } from "@/src/receipts/trips";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * Setting up receipts and mileage (story 21.1): the chart of accounts, mileage rates and who the module is open to.
 * Everything but `getReceiptsOpenTo` needs `receipts.set_up`. Changes are recorded with ids, years, counts and enum
 * values only: never an amount, a rate or a name.
 */

const PERMISSION = "receipts.set_up" as const;

export type { Account, ChartYear, FoundPlace, ImportMode, Rate, ReceiptSettings, SavedPlace };

export const ACCOUNT_GONE = "This account isn't there any more. Reload the page.";
export const RATE_GONE = "This rate isn't there any more. Reload the page.";
export const PREVIEW_STALE = "The chart changed since the preview. Preview it again.";
export const CONFIRM_RETIRE = "This retires more than half of the year's accounts. Confirm that you mean to.";

/** Who the module is open to. The menu and pages follow it, so it needs no permission and records nothing. */
export async function getReceiptsOpenTo(): Promise<ReceiptsOpenTo> {
  return (await readReceiptSettings(getDb())).openTo;
}

/** Each settings page reads only what it shows (story 19.7). A refusal is recorded; the read itself is not. */
export async function assertReceiptsSetup(actor: Actor | null): Promise<void> {
  await assertAccess(actor, { permission: PERMISSION, action: "receipt_setup.viewed", record: { type: "receipt_setup" } });
}

export async function getReceiptsAccess(actor: Actor | null): Promise<ReceiptsOpenTo> {
  await assertReceiptsSetup(actor);
  return (await readReceiptSettings(getDb())).openTo;
}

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

export type MileageSetup = Pick<ReceiptSettings, "rateCheckedOn" | "rateCheckMonths"> & { rates: Rate[] };

export async function getMileageSetup(actor: Actor | null): Promise<MileageSetup> {
  await assertReceiptsSetup(actor);
  const db = getDb();
  const [{ rateCheckedOn, rateCheckMonths }, rates] = await Promise.all([readReceiptSettings(db), listRates(db)]);
  return { rateCheckedOn, rateCheckMonths, rates };
}

export async function getChurchSetup(actor: Actor | null): Promise<SavedPlace | null> {
  await assertReceiptsSetup(actor);
  return readChurchPlace(getDb());
}

/** Whether to ask on Home if the mileage rate is still the IRS rate: only once the module is open to everyone. */
export async function isRateCheckDue(actor: UserActor, now: Date = new Date()): Promise<boolean> {
  if (!can(actor, PERMISSION)) return false;
  const db = getDb();
  const settings = await readReceiptSettings(db);
  if (settings.openTo !== "everyone") return false;
  return rateReminder(settings.rateCheckedOn, (await listRates(db)).length > 0, churchDate(now), settings.rateCheckMonths).due;
}

/** A refusal that is not about permission: rolls back and records nothing. */
class SetupRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const invalid = (error: z.ZodError) => new SetupRefusal("invalid_input", "Check the highlighted fields.", fieldErrors(error));
const badField = (field: string, message: string) => new SetupRefusal("invalid_input", "Check the highlighted fields.", { [field]: message });

function parse<S extends z.ZodType>(schema: S, raw: unknown): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error);
  return parsed.data;
}

/** The permission is checked before the input, so a refusal is recorded whatever was sent. */
async function attempt<T>(actor: Actor | null, action: string, type: string, work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await assertAccess(actor, { permission: PERMISSION, action, record: { type } });
    return ok(await work());
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof SetupRefusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

/** One recorded change. `run` throws SetupRefusal to leave everything as it was. */
function change<T>(actor: Actor | null, action: string, type: string, run: (tx: Tx, actor: UserActor) => Promise<T>, about: (r: T) => { id?: string; details?: Record<string, unknown> } = () => ({})) {
  return withAccess<T>(
    actor,
    { permission: PERMISSION, action, record: { type, id: (r) => about(r).id ?? null }, details: (r) => about(r).details ?? {} },
    run,
  );
}

const yearField = z.coerce.number().int().min(CHART_YEAR_MIN, { error: `Enter a year from ${CHART_YEAR_MIN}.` }).max(CHART_YEAR_MAX, { error: `Enter a year up to ${CHART_YEAR_MAX}.` });
const nameField = z.string().trim().min(1, { error: "Enter a name." }).max(ACCOUNT_NAME_MAX, { error: "That name is too long." });
const groupField = z
  .string()
  .trim()
  .max(ACCOUNT_GROUP_MAX, { error: "That group is too long." })
  .transform((s) => s || null);
const numberField = z.string().trim().max(ACCOUNT_NUMBER_MAX, { error: "That number is too long." }).regex(ACCOUNT_NUMBER, { error: "Enter a number, like 5050 or 5050.1." });
const idField = z.uuid();

export async function setReceiptsOpenTo(actor: Actor | null, raw: unknown): Promise<ActionResult<{ openTo: ReceiptsOpenTo }>> {
  return attempt(actor, "receipt_setup.opened", "receipt_setup", async () => {
    const openTo = parse(z.enum(receiptsOpenTo, { error: "Choose who the module is open to." }), raw);
    return change(
      actor,
      "receipt_setup.opened",
      "receipt_setup",
      async (tx, a) => {
        const from = (await readReceiptSettings(tx)).openTo;
        await saveReceiptSettingsTx(tx, { openTo }, a.userId);
        return { openTo, from };
      },
      (r) => ({ details: { from: r.from, to: r.openTo } }),
    );
  });
}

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

/**
 * Story 21.3: the church's own address, the "Church" shortcut when a trip is logged. Searched here as well as on the
 * mileage pages, so it can be set while the module is still closed.
 */
export async function searchChurchPlaces(actor: Actor | null, raw: unknown, get: MapGet = mapGet()): Promise<ActionResult<FoundPlace[]>> {
  return attempt(actor, "receipt_setup.place_searched", "receipt_setup", async () => {
    const q = parse(z.string().trim().min(2, { error: "Type at least two letters." }).max(QUERY_MAX), raw);
    const user = await assertAccess(actor, { permission: PERMISSION, action: "receipt_setup.place_searched", record: { type: "receipt_setup" } });
    if (!(await takePlaceRequest(getDb(), user.userId))) throw new SetupRefusal("busy", "That is a lot of searches. Wait a minute.");
    let found: FoundPlace[];
    try {
      found = await findPlaces(get, q, await readChurchPlace(getDb()));
    } catch {
      throw new SetupRefusal("down", "Search isn’t working right now. Try again later.");
    }
    // A town alone is not the church's address.
    return found.filter((p) => p.precision === "address");
  });
}

const churchSchema = z.object({
  label: z.string().trim().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

/** Null removes it. Recorded without the address. */
export async function setChurchPlace(actor: Actor | null, raw: unknown): Promise<ActionResult<{ saved: boolean }>> {
  return attempt(actor, "receipt_setup.church_place_set", "receipt_setup", async () => {
    const place = raw === null ? null : parse(churchSchema, raw);
    return change(actor, "receipt_setup.church_place_set", "receipt_setup", async (tx, a) => {
      await saveChurchPlaceTx(tx, place, a.userId);
      return { saved: place !== null };
    });
  });
}

/** Story 21.11: where everyone's reports are emailed until they choose their own. */
export async function getChurchReportEmails(actor: Actor | null): Promise<string[]> {
  await assertReceiptsSetup(actor);
  return (await readChurchReportEmails(getDb())) ?? [];
}

/** Empty removes them. Recorded as a count, without the addresses. */
export async function setChurchReportEmails(actor: Actor | null, raw: unknown): Promise<ActionResult<{ count: number }>> {
  return attempt(actor, "receipt_setup.report_emails_set", "receipt_setup", async () => {
    const parsed = parseReportEmails(parse(z.string().max(2000), raw));
    if ("problem" in parsed) throw new SetupRefusal("invalid_input", parsed.problem);
    return change(
      actor,
      "receipt_setup.report_emails_set",
      "receipt_setup",
      async (tx, a) => {
        await saveChurchReportEmailsTx(tx, parsed.list.length ? parsed.list : null, a.userId);
        return { count: parsed.list.length };
      },
      (r) => ({ details: { count: r.count } }),
    );
  });
}
