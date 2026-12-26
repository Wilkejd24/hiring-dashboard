// Lists the applications of one role or several, current or archived.

import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { type ApplicationOrigin, type ApplicationOutcome, type ApplicationRating } from "./model";
import { roleIdSchema } from "./roles";
import * as schema from "./schema";
import { stageLabel, type StageLabel } from "./setup-definition";
import { versionsOf, currentByRole, ofRole } from "./role-versions";

export type ApplicationListItem = {
  id: string;
  personId: string;
  name: string;
  hasEmail: boolean;
  stage: StageLabel;
  /** Sort key for stage order: position in the role's stages; removed stages after. */
  stageOrder: number;
  origin: ApplicationOrigin;
  source: string | null;
  outcome: ApplicationOutcome | null;
  rating: ApplicationRating | null;
  createdAt: Date;
  /** Story 9.1 (E09-REQ-01): null until a staff user first opens the profile. */
  firstOpenedAt: Date | null;
};

/**
 * E02-UX-20..26: every application in the role, open or ended, with its stage
 * label. Archived people's applications are left out (E06-REQ-28); with
 * `archived`, only theirs are listed (the Archived filter, E06-REQ-29).
 */
export async function listApplicationsTx(tx: Tx, roleId: string, opts: { archived?: boolean } = {}): Promise<ApplicationListItem[]> {
  if (!roleIdSchema.safeParse(roleId).success) return [];
  return (await listApplicationsByRoleTx(tx, [roleId], opts)).get(roleId) ?? [];
}

/**
 * `listApplicationsTx` for several roles in two queries, by role id (every listed role has an entry, maybe empty).
 * Needs you reads all its roles this way: each query is a round trip to the database.
 */
export async function listApplicationsByRoleTx(
  tx: Tx,
  roleIds: readonly string[],
  opts: { archived?: boolean } = {},
): Promise<Map<string, ApplicationListItem[]>> {
  const found = await applicationRowsTx(tx, roleIds, opts.archived ? "archived" : "current");
  return new Map([...found].map(([roleId, rows]) => [roleId, rows.map((r) => r.item)]));
}

/** Story 19.8: what the Needs you rules ask of each current application of these roles, and no names. */
export async function listApplicationStatesTx(tx: Tx, roleIds: readonly string[]) {
  if (roleIds.length === 0) return [];
  return tx
    .select({ id: schema.application.id, roleId: schema.application.roleId, outcome: schema.application.outcome, rating: schema.application.rating })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(inArray(schema.application.roleId, [...roleIds]), isNull(person.archivedAt)));
}

/** One role's current applications and, when asked for, its archived ones, read together (two queries in all). */
export async function listApplicationsWithArchivedTx(
  tx: Tx,
  roleId: string,
  opts: { archived: boolean },
): Promise<{ applications: ApplicationListItem[]; archivedApplications: ApplicationListItem[] }> {
  const rows = (await applicationRowsTx(tx, [roleId], opts.archived ? "both" : "current")).get(roleId) ?? [];
  return { applications: rows.filter((r) => !r.archived).map((r) => r.item), archivedApplications: rows.filter((r) => r.archived).map((r) => r.item) };
}

async function applicationRowsTx(
  tx: Tx,
  roleIds: readonly string[],
  which: "current" | "archived" | "both",
): Promise<Map<string, { item: ApplicationListItem; archived: boolean }[]>> {
  const ids = roleIds.filter((id) => roleIdSchema.safeParse(id).success);
  const result = new Map<string, { item: ApplicationListItem; archived: boolean }[]>(ids.map((id) => [id, []]));
  const versions = await versionsOf(tx, ids);
  if (versions.size === 0) return result;
  const currentOf = currentByRole(versions);
  const rows = await tx
    .select({
      id: schema.application.id,
      roleId: schema.application.roleId,
      personId: person.id,
      name: person.name,
      email: person.email,
      stageId: schema.application.stageId,
      origin: schema.application.origin,
      source: schema.application.source,
      outcome: schema.application.outcome,
      rating: schema.application.rating,
      createdAt: schema.application.createdAt,
      firstOpenedAt: schema.application.firstOpenedAt,
      archivedAt: person.archivedAt,
    })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(
      and(
        inArray(schema.application.roleId, [...currentOf.keys()]),
        which === "both" ? undefined : which === "archived" ? isNotNull(person.archivedAt) : isNull(person.archivedAt),
      ),
    )
    .orderBy(asc(schema.application.createdAt), asc(schema.application.id));
  const versionsFor = ofRole(versions);
  const positions = new Map([...currentOf].map(([roleId, current]) => [roleId, new Map(current.definition.stages.map((s, i) => [s.id, i]))]));
  for (const r of rows) {
    const stage = stageLabel(r.stageId, versionsFor(r.roleId));
    result.get(r.roleId)!.push({ archived: r.archivedAt !== null, item: {
      id: r.id,
      personId: r.personId,
      name: r.name,
      hasEmail: Boolean(r.email),
      stage,
      stageOrder: positions.get(r.roleId)!.get(r.stageId) ?? 1000,
      origin: r.origin,
      source: r.source,
      outcome: r.outcome,
      rating: r.rating,
      createdAt: r.createdAt,
      firstOpenedAt: r.firstOpenedAt,
    } });
  }
  return result;
}
