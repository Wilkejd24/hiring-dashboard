// Turns a database row into the JSON an export holds: what is left out, and staff names beside staff ids.

import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { user } from "@/data/core/schema";

/** Columns never exported: generated search vectors and token hashes. */
const OMITTED = new Set(["search", "tokenHash"]);

export type Row = Record<string, unknown>;
export type Json = Record<string, unknown>;

const staffColumnCache = new Map<PgTable, string[]>();

/** The property names of `table`'s columns that reference `user`. */
function staffColumns(table: PgTable): string[] {
  const cached = staffColumnCache.get(table);
  if (cached) return cached;
  const columns = Object.entries(getTableColumns(table));
  const keys: string[] = [];
  for (const fk of getTableConfig(table).foreignKeys) {
    const ref = fk.reference();
    if (getTableName(ref.foreignTable) !== getTableName(user)) continue;
    for (const column of ref.columns) {
      const key = columns.find(([, c]) => c === column)?.[0];
      if (key) keys.push(key);
    }
  }
  staffColumnCache.set(table, keys);
  return keys;
}

/** `createdBy` → `createdByName`; `actorUserId` → `actorUserName`. */
const nameKey = (key: string) => (key.endsWith("Id") ? `${key.slice(0, -2)}Name` : `${key}Name`);

/** Adds every staff user id `rows` name (through columns referencing `user`) to `into`. */
export function collectStaff(table: PgTable, rows: Row[], into: Set<string>) {
  const keys = staffColumns(table);
  for (const row of rows) for (const key of keys) if (typeof row[key] === "string") into.add(row[key] as string);
}

/** One row as JSON: dates ISO UTC, search vectors, token hashes and bytes left out, staff names beside staff ids. */
export function serialize(table: PgTable, row: Row, staff: Map<string, string>, omit: readonly string[] = []): Json {
  const out: Json = {};
  const staffKeys = staffColumns(table);
  for (const [key, value] of Object.entries(row)) {
    if (OMITTED.has(key) || omit.includes(key)) continue;
    if (value instanceof Uint8Array) continue;
    out[key] = value instanceof Date ? value.toISOString() : value;
    if (staffKeys.includes(key)) out[nameKey(key)] = typeof value === "string" ? (staff.get(value) ?? null) : null;
  }
  return out;
}
