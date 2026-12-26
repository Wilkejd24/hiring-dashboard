// The two query conditions Needs you shares: the role's newest setup, and history that is not a stage removal.

import { and, eq, isNull, or, sql } from "drizzle-orm";
import * as schema from "./schema";
import { STAGE_REMOVED_REASON } from "./stage-removal";

/**
 * AD-5 (amended 2026-12-22): stages belong to the role, so these join its newest setup version, not the application's
 * own. A removal move (`STAGE_REMOVED_REASON`) is the role changing, not staff acting on the person.
 */
export const currentSetup = () =>
  and(
    eq(schema.roleSetupVersion.roleId, schema.application.roleId),
    sql`${schema.roleSetupVersion.version} = (select max(v.version) from ${schema.roleSetupVersion} v where v.role_id = ${schema.application.roleId})`,
  );
export const notStageRemoval = () =>
  or(isNull(schema.applicationHistory.reason), sql`${schema.applicationHistory.reason} not like ${`${STAGE_REMOVED_REASON}%`}`);
