/**
 * Which offboardings still have a step open, asked of the database in the query that lists them, so that a finished one
 * is never read again by the menu or Home. It says the same as `viewRunTx`'s `finished`, reason by reason; a test holds
 * the two together.
 */

import { and, isNull, sql, type SQL } from "drizzle-orm";
import { person, user } from "@/data/core/schema";
import { notArchivedSql } from "@/data/hiring/archive";
import * as s from "@/data/hiring/schema";
import { receipt, receiptTrip } from "@/data/receipts/schema";
import { offboarding, offboardingTask as task } from "@/data/offboarding/run-schema";
import type { StepMark } from "@/data/offboarding/step-kinds";
import { timeOff, timeOffSettings } from "@/data/time-off/schema";

const who = sql`${offboarding.personId}`;

/** A step of this offboarding that the portal ticks itself, not set aside as "Not needed". */
const has = (mark: StepMark) => sql`exists (select 1 from ${task} where ${task.offboardingId} = ${offboarding.id} and ${task.mark} = ${mark} and ${task.skippedAt} is null)`;

const ordinaryOpen = sql`exists (select 1 from ${task} where ${task.offboardingId} = ${offboarding.id} and ${task.doneAt} is null and ${task.skippedAt} is null
  and (${task.mark} is null or ${task.mark} not in ('portal_access', 'receipts', 'leftovers')))`;

/** "Staff portal" is open while they can still sign in, so turning access back on opens it again. */
const portalOpen = sql`(${has("portal_access")} and exists (select 1 from ${user} where ${user.id} = ${who} and ${user.active}))`;

const receiptsOpen = sql`(${has("receipts")} and (
  exists (select 1 from ${receipt} where ${receipt.ownerId} = ${who} and ${receipt.state} = 'to_hand_in')
  or exists (select 1 from ${receiptTrip} where ${receiptTrip.ownerId} = ${who} and ${receiptTrip.state} = 'to_hand_in')))`;

function leftoversOpen(now: Date): SQL {
  const links = sql`exists (select 1 from ${s.shareLink} inner join ${s.role} on ${s.role.id} = ${s.shareLink.roleId}
    where ${s.shareLink.revokedAt} is null and ${s.role.status} in ('open', 'on_hold')
    and (${s.shareLink.createdBy} = ${who} or ${s.role.hiringLeadId} = ${who}
      or exists (select 1 from ${s.roleTeamMember} where ${s.roleTeamMember.roleId} = ${s.role.id} and ${s.roleTeamMember.userId} = ${who})))`;
  const interviews = sql`exists (select 1 from ${s.interview}
    inner join ${s.interviewInterviewer} on ${s.interviewInterviewer.interviewId} = ${s.interview.id}
    inner join ${s.application} on ${s.application.id} = ${s.interview.applicationId}
    inner join ${person} on ${person.id} = ${s.application.personId}
    where ${s.interviewInterviewer.userId} = ${who} and ${s.interview.status} <> 'cancelled' and ${notArchivedSql}
    and (${s.interview.status} <> 'scheduled' or ${s.interview.startsAt} + ${s.interview.lengthMinutes} * interval '1 minute' > ${now.toISOString()}::timestamptz))`;
  const calendar = sql`exists (select 1 from ${s.calendarConnection} where ${s.calendarConnection.connectedBy} = ${who})`;
  const offWork = sql`exists (select 1 from ${timeOffSettings} where ${timeOffSettings.approverId} = ${who}
    or exists (select 1 from ${timeOff} where ${timeOff.personId} = ${who} and ${timeOff.state} = 'asked'))`;
  return sql`(${has("leftovers")} and (${links} or ${interviews} or ${calendar} or ${offWork}))`;
}

export const unfinished = (now: Date): SQL => and(isNull(offboarding.endedAt), sql`(${ordinaryOpen} or ${portalOpen} or ${receiptsOpen} or ${leftoversOpen(now)})`)!;
