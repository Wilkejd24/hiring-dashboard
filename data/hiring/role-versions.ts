// Reads the setup versions of roles, for stage labels.

import { inArray } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { type SetupDefinition } from "./setup-definition";

export type VersionRow = { id: string; roleId: string; version: number; definition: SetupDefinition };

/** Every setup version of the listed roles, by version id (stage labels, AD-13). */
export async function versionsOf(tx: Tx, roleIds: string[]): Promise<Map<string, VersionRow>> {
  if (roleIds.length === 0) return new Map();
  const rows = await tx
    .select({
      id: schema.roleSetupVersion.id,
      roleId: schema.roleSetupVersion.roleId,
      version: schema.roleSetupVersion.version,
      definition: schema.roleSetupVersion.definition,
    })
    .from(schema.roleSetupVersion)
    .where(inArray(schema.roleSetupVersion.roleId, roleIds));
  return new Map(rows.map((r) => [r.id, r]));
}

/** A role's versions among rows `versionsOf` returned, for `stageLabel`. */
export function ofRole(versions: Map<string, VersionRow>): (roleId: string) => VersionRow[] {
  const byRole = new Map<string, VersionRow[]>();
  for (const v of versions.values()) byRole.set(v.roleId, [...(byRole.get(v.roleId) ?? []), v]);
  return (roleId) => byRole.get(roleId) ?? [];
}

/** The highest version per role, from rows `versionsOf` returned. */
export function currentByRole(versions: Map<string, VersionRow>): Map<string, VersionRow> {
  const current = new Map<string, VersionRow>();
  for (const v of versions.values()) {
    const best = current.get(v.roleId);
    if (!best || v.version > best.version) current.set(v.roleId, v);
  }
  return current;
}
