// Looks up staff members' names by their ids.

import { inArray } from "drizzle-orm";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";

export async function userNamesTx(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}
