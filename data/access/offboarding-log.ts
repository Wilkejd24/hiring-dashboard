// What the access log keeps from the person leaving.

import { sql, type SQL } from "drizzle-orm";
import { auditEvent } from "@/data/core/schema";
import { offboarding } from "@/data/offboarding/run-schema";
import { RUN_RECORD } from "./offboarding-door";

/**
 * Story 26.4: a person never sees the log's lines about their own leaving, an admin included: none that names their
 * offboarding, and while they have one, none that names no offboarding either (a list read, or a try at starting one).
 */
export function notAboutTheirLeaving(viewerId: string): SQL {
  return sql`not (${auditEvent.recordType} = ${RUN_RECORD} and (
    exists (select 1 from ${offboarding} where ${offboarding.personId} = ${viewerId} and ${offboarding.id}::text = ${auditEvent.recordId})
    or (${auditEvent.recordId} is null and exists (select 1 from ${offboarding} where ${offboarding.personId} = ${viewerId}))
  ))`;
}
