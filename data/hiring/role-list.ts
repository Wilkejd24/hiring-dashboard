// Lists every role with its counts.

import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { notArchivedSql } from "./archive";
import * as schema from "./schema";
import { type RoleSummary, summaryColumns, v1 } from "./roles";

/** `notOpenedCount` (story 9.1, E09-REQ-03): active applications no staff user has opened yet. */
export type RoleListItem = RoleSummary & { activeCount: number; notOpenedCount: number; stageCounts: RoleStageCount[] };
export type RoleStageCount = { stageId: string; name: string; count: number };

const STATUS_ORDER = sql`case ${schema.role.status} when 'open' then 0 when 'on_hold' then 1 when 'draft' then 2 when 'filled' then 3 else 4 end`;

/** Story 19.8: each role's id, title and status, for counting. */
export async function listRoleStatesTx(tx: Tx) {
  return tx.select({ id: schema.role.id, title: schema.role.title, status: schema.role.status }).from(schema.role);
}

/**
 * Every role with its active (open) application count: Open, On Hold, Draft,
 * then Filled and Closed. Archived people are not counted (E06-REQ-28).
 */
export async function listRolesTx(tx: Tx): Promise<RoleListItem[]> {
  return tx
    .select({
      ...summaryColumns,
      activeCount: sql<number>`(select count(*)::int from ${schema.application} where ${schema.application.roleId} = ${schema.role.id} and ${schema.application.outcome} is null and ${notArchivedSql})`,
      notOpenedCount: sql<number>`(select count(*)::int from ${schema.application} where ${schema.application.roleId} = ${schema.role.id} and ${schema.application.outcome} is null and ${schema.application.firstOpenedAt} is null and ${notArchivedSql})`,
      // Active candidates per stage, in stage order. A stage takes its name and place from the newest setup version that has it.
      stageCounts: sql<RoleStageCount[]>`(
        select coalesce(json_agg(json_build_object('stageId', c.stage_id, 'name', s.name, 'count', c.n) order by s.position, s.name), '[]'::json)
        from (
          select ${schema.application.stageId} as stage_id, count(*)::int as n from ${schema.application}
          where ${schema.application.roleId} = ${schema.role.id} and ${schema.application.outcome} is null and ${notArchivedSql}
          group by ${schema.application.stageId}
        ) c
        cross join lateral (
          select e.stage->>'name' as name, e.position
          from ${schema.roleSetupVersion} v cross join lateral jsonb_array_elements(v.definition->'stages') with ordinality as e(stage, position)
          where v.role_id = ${schema.role.id} and e.stage->>'id' = c.stage_id::text
          order by v.version desc limit 1
        ) s
      )`,
    })
    .from(schema.role)
    .leftJoin(v1, and(eq(v1.roleId, schema.role.id), eq(v1.version, 1)))
    .orderBy(STATUS_ORDER, asc(schema.role.title), asc(schema.role.id));
}
