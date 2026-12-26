// Deletes applicant links that can never work again.

import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { APPLICANT_LINK_DAYS_AFTER_OUTCOME, WELCOME_LINK_DAYS_AFTER_START } from "./model";
import { isHeldSql } from "./retention";
import * as schema from "./schema";
import { deleteWhere } from "./purge-rows";

/**
 * Deferred from Epic 4: deletes applicant links that can never work again
 * (E04-REQ-18): replaced, or their application decided more than
 * `APPLICANT_LINK_DAYS_AFTER_OUTCOME` days before `now` (or with an outcome
 * and no date). A Hired application with onboarding follows the welcome rule
 * instead (AD-E8-7): its link lives to the end of start date +
 * `WELCOME_LINK_DAYS_AFTER_START` days and dies with a cancelled onboarding.
 * Links of held applications stay. Returns how many.
 */
export async function pruneApplicantLinksTx(tx: Tx, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - APPLICANT_LINK_DAYS_AFTER_OUTCOME * 24 * 60 * 60 * 1000);
  const today = churchDate(now);
  const hiredWithOnboarding = sql`(${schema.application.outcome} = 'hired' and exists (select 1 from ${schema.onboarding} o where o.application_id = ${schema.application.id}))`;
  const onboardingEnded = sql`exists (select 1 from ${schema.onboarding} o where o.application_id = ${schema.application.id} and (o.status = 'cancelled' or o.start_date + ${WELCOME_LINK_DAYS_AFTER_START}::int < ${today}::date))`;
  const dead = tx
    .select({ id: schema.applicantLink.id })
    .from(schema.applicantLink)
    .innerJoin(schema.application, eq(schema.application.id, schema.applicantLink.applicationId))
    .where(
      and(
        or(
          isNotNull(schema.applicantLink.replacedAt),
          and(hiredWithOnboarding, onboardingEnded),
          and(
            isNotNull(schema.application.outcome),
            sql`not ${hiredWithOnboarding}`,
            or(isNull(schema.application.decidedAt), lt(schema.application.decidedAt, cutoff)),
          ),
        ),
        sql`not ${isHeldSql}`,
      ),
    );
  return deleteWhere(tx, schema.applicantLink, inArray(schema.applicantLink.id, dead));
}
