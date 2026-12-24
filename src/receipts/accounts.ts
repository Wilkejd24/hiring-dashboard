import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Db, Tx } from "../platform/db";
import type { ParsedAccount } from "./chart-parse";
import { receiptAccount, receiptChartYear } from "./schema";

/**
 * The chart of accounts, one per year (old app, src/lib/accounts.ts). An account is never deleted, only retired, so a
 * receipt filed under it keeps it. Every writer of a year takes that year's row lock first.
 */

export type Account = { id: string; year: number; number: string; name: string; group: string | null; position: number; retired: boolean };
export type ChartYear = { year: number; total: number; active: number };

const columns = {
  id: receiptAccount.id,
  year: receiptAccount.year,
  number: receiptAccount.number,
  name: receiptAccount.name,
  group: receiptAccount.groupName,
  position: receiptAccount.position,
  retiredAt: receiptAccount.retiredAt,
};

/** A year's accounts in numeric order. */
export async function listAccounts(db: Db | Tx, year: number): Promise<Account[]> {
  const rows = await db.select(columns).from(receiptAccount).where(eq(receiptAccount.year, year)).orderBy(asc(receiptAccount.position), asc(receiptAccount.createdAt));
  return rows
    .map(({ retiredAt, ...r }) => ({ ...r, retired: retiredAt !== null }))
    .sort((a, b) => parseFloat(a.number) - parseFloat(b.number) || a.number.localeCompare(b.number));
}

/** Every chart year, newest first, with how many accounts it holds. */
export async function listChartYears(db: Db | Tx): Promise<ChartYear[]> {
  const rows = await db
    .select({
      year: receiptChartYear.year,
      total: sql<number>`count(${receiptAccount.id})::int`,
      active: sql<number>`(count(${receiptAccount.id}) filter (where ${receiptAccount.retiredAt} is null))::int`,
    })
    .from(receiptChartYear)
    .leftJoin(receiptAccount, eq(receiptAccount.year, receiptChartYear.year))
    .groupBy(receiptChartYear.year);
  return rows.sort((a, b) => b.year - a.year);
}

async function lockYear(tx: Tx, year: number): Promise<boolean> {
  const rows = await tx.select({ year: receiptChartYear.year }).from(receiptChartYear).where(eq(receiptChartYear.year, year)).for("update");
  return rows.length > 0;
}

export type AccountFields = { number: string; name: string; group: string | null };

const rows = (year: number, list: AccountFields[], from: number) =>
  list.map((a, i) => ({ id: uuidv7(), year, number: a.number, name: a.name, groupName: a.group, position: from + i }));

export async function addAccountTx(tx: Tx, year: number, input: AccountFields): Promise<{ id: string } | { duplicate: true } | { missing: true }> {
  if (!(await lockYear(tx, year))) return { missing: true };
  const existing = await listAccounts(tx, year);
  if (existing.some((a) => a.number === input.number)) return { duplicate: true };
  const [row] = rows(year, [input], existing.length);
  await tx.insert(receiptAccount).values(row!);
  return { id: row!.id };
}

/** Takes the lock of the year an account is in; false when there is no such account. */
async function lockYearOf(tx: Tx, id: string): Promise<boolean> {
  const [row] = await tx.select({ year: receiptAccount.year }).from(receiptAccount).where(eq(receiptAccount.id, id));
  return row ? lockYear(tx, row.year) : false;
}

/** Changes an account's name and group. Its number stays: that is how it is known across years. */
export async function renameAccountTx(tx: Tx, id: string, input: { name: string; group: string | null }): Promise<boolean> {
  if (!(await lockYearOf(tx, id))) return false;
  const changed = await tx
    .update(receiptAccount)
    .set({ name: input.name, groupName: input.group, updatedAt: new Date() })
    .where(eq(receiptAccount.id, id))
    .returning({ id: receiptAccount.id });
  return changed.length > 0;
}

/** Retires an account or brings it back. Asking for what it already is keeps its first retirement time. */
export async function setRetiredTx(tx: Tx, id: string, retired: boolean): Promise<boolean> {
  if (!(await lockYearOf(tx, id))) return false;
  const changed = await tx
    .update(receiptAccount)
    .set({ retiredAt: retired ? sql`coalesce(${receiptAccount.retiredAt}, now())` : null, updatedAt: new Date() })
    .where(eq(receiptAccount.id, id))
    .returning({ id: receiptAccount.id });
  return changed.length > 0;
}

/** Starts a year: empty, or with the active accounts of `fromYear`. */
export async function addYearTx(tx: Tx, year: number, fromYear: number | null): Promise<{ copied: number } | { exists: true } | { nothing: true }> {
  const source = fromYear === null ? [] : (await listAccounts(tx, fromYear)).filter((a) => !a.retired);
  if (fromYear !== null && source.length === 0) return { nothing: true };
  const made = await tx.insert(receiptChartYear).values({ year }).onConflictDoNothing().returning({ year: receiptChartYear.year });
  if (made.length === 0) return { exists: true };
  if (source.length) await tx.insert(receiptAccount).values(rows(year, source, 0));
  return { copied: source.length };
}

/**
 * "add": only numbers not yet in the year are added; nothing else changes.
 * "replace": the year matches the list. New numbers are added, existing ones take the list's name and group (and come
 * back if retired), and numbers missing from the list are retired. A list with no group for an account leaves its group.
 */
export type ImportMode = "add" | "replace";

export type ImportPlan = {
  fresh: ParsedAccount[];
  present: number;
  renamed: { number: string; current: string; incoming: string }[];
  restored: { number: string; name: string }[];
  regrouped: { number: string; name: string; current: string | null; incoming: string }[];
  retire: { id: string; number: string; name: string }[];
  /** Accounts whose name or group would change. */
  updates: { id: string; name: string; group: string | null }[];
  /** How many of the year's accounts are in use now. */
  active: number;
};

export function planImport(existing: Account[], parsed: ParsedAccount[], mode: ImportMode): ImportPlan {
  const byNumber = new Map(existing.map((a) => [a.number, a]));
  const inFile = new Set(parsed.map((p) => p.number));
  const present = parsed.filter((p) => byNumber.has(p.number));
  const replace = mode === "replace";
  return {
    fresh: parsed.filter((p) => !byNumber.has(p.number)),
    present: present.length,
    renamed: replace
      ? present.filter((p) => byNumber.get(p.number)!.name !== p.name).map((p) => ({ number: p.number, current: byNumber.get(p.number)!.name, incoming: p.name }))
      : [],
    restored: replace ? present.filter((p) => byNumber.get(p.number)!.retired).map((p) => ({ number: p.number, name: p.name })) : [],
    regrouped: replace
      ? present.flatMap((p) => {
          const a = byNumber.get(p.number)!;
          return p.group === null || a.group === p.group ? [] : [{ number: p.number, name: p.name, current: a.group, incoming: p.group }];
        })
      : [],
    retire: replace ? existing.filter((a) => !a.retired && !inFile.has(a.number)).map((a) => ({ id: a.id, number: a.number, name: a.name })) : [],
    updates: replace
      ? present.flatMap((p) => {
          const a = byNumber.get(p.number)!;
          const group = p.group ?? a.group;
          return a.name === p.name && a.group === group ? [] : [{ id: a.id, name: p.name, group }];
        })
      : [],
    active: existing.filter((a) => !a.retired).length,
  };
}

/** Whether a plan retires more than half of the year's accounts in use, so it is asked about again. */
export const retiresMostOfTheYear = (plan: Pick<ImportPlan, "retire" | "active">) => plan.retire.length * 2 > plan.active;

/** Locks the year, then returns what the list would do to it now; null when there is no such year. */
export async function planImportTx(tx: Tx, year: number, parsed: ParsedAccount[], mode: ImportMode): Promise<ImportPlan | null> {
  if (!(await lockYear(tx, year))) return null;
  return planImport(await listAccounts(tx, year), parsed, mode);
}

/** Saves a plan made by `planImportTx` in the same transaction. Nothing is deleted. */
export async function applyImportTx(tx: Tx, year: number, plan: ImportPlan): Promise<void> {
  const base = (await listAccounts(tx, year)).length;
  if (plan.fresh.length) await tx.insert(receiptAccount).values(rows(year, plan.fresh, base));
  const now = new Date();
  for (const u of plan.updates) {
    await tx.update(receiptAccount).set({ name: u.name, groupName: u.group, updatedAt: now }).where(eq(receiptAccount.id, u.id));
  }
  if (plan.restored.length) {
    const numbers = plan.restored.map((r) => r.number);
    await tx.update(receiptAccount).set({ retiredAt: null, updatedAt: now }).where(and(eq(receiptAccount.year, year), inArray(receiptAccount.number, numbers)));
  }
  if (plan.retire.length) {
    await tx
      .update(receiptAccount)
      .set({ retiredAt: now, updatedAt: now })
      .where(and(inArray(receiptAccount.id, plan.retire.map((a) => a.id)), isNull(receiptAccount.retiredAt)));
  }
}
