import { and, asc, eq, exists, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { daysBetween } from "./start-date";

/**
 * Epic 8 story 8.7 (E08-REQ-49..51, AD-E8-6): which new hires are due a reminder today, and the claim that makes
 * each reminder go out at most once. Each operation takes an open transaction and checks no app-role permission:
 * the daily job reaches them through `data/access/onboarding-reminders.ts`. Dates are church-time `YYYY-MM-DD`.
 */

export type ReminderKind = 7 | 2;

/** E08-REQ-49, 50: the days before the start date a reminder goes out. */
export const REMINDER_DAYS = [7, 2] as const;

/**
 * Which reminder, if any, a hire is due on `today` (AD-E8-6): the 7-day reminder on 7 days before the start, or later
 * while it is still more than 2 days away and was missed (an outage); the 2-day reminder on 2 days before, or the day
 * after that (a missed day). Never on or after the start date; each only while not yet sent.
 */
export function reminderDue(today: string, startDate: string, sent: { seven: boolean; two: boolean }): ReminderKind | null {
  const days = daysBetween(today, startDate);
  if (days <= 0) return null;
  if (days <= 2) return sent.two ? null : 2;
  if (days <= 7) return sent.seven ? null : 7;
  return null;
}

/**
 * What a reminder is about: an Open task of the hire's, due by the start date, that they can do. A read-and-sign task
 * with no live file and no instructions is left out (`nothingToRead`, here as SQL).
 */
const openTaskDueByStart = and(
  eq(schema.onboardingTask.onboardingId, schema.onboarding.id),
  eq(schema.onboardingTask.assigneeKind, "new_hire"),
  eq(schema.onboardingTask.state, "open"),
  lte(schema.onboardingTask.dueDate, sql`${schema.onboarding.startDate}`),
  sql`(${schema.onboardingTask.hireTaskKind} is distinct from 'acknowledge'
    or coalesce(${schema.onboardingTask.details}, '') ~ '[^[:space:]]'
    or exists (select 1 from ${schema.companyFile} where ${schema.companyFile.id} = ${schema.onboardingTask.companyFileId} and ${schema.companyFile.removedAt} is null))`,
);

export type DueReminder = { onboardingId: string; applicationId: string; roleTitle: string; personName: string; startDate: string; kind: ReminderKind };

/**
 * E08-REQ-49, 50: the reminders due on `today`: active onboardings, welcome sent, the person not archived, with an
 * email address, and at least one Open new-hire task due on or before the start date.
 */
export async function dueRemindersTx(tx: Tx, today: string): Promise<DueReminder[]> {
  const rows = await tx
    .select({
      onboardingId: schema.onboarding.id,
      applicationId: schema.onboarding.applicationId,
      startDate: schema.onboarding.startDate,
      sent7: schema.onboarding.reminder7SentAt,
      sent2: schema.onboarding.reminder2SentAt,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      roleTitle: schema.role.title,
      personName: person.name,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(
      and(
        eq(schema.onboarding.status, "active"),
        isNotNull(schema.onboarding.welcomeSentAt),
        eq(schema.application.outcome, "hired"),
        isNull(person.archivedAt),
        isNotNull(person.email),
        sql`${schema.onboarding.startDate} > ${today}::date`,
        sql`${schema.onboarding.startDate} <= (${today}::date + 7)`,
        exists(
          tx
            .select({ one: sql`1` })
            .from(schema.onboardingTask)
            .where(
              openTaskDueByStart,
            ),
        ),
      ),
    )
    .orderBy(asc(schema.onboarding.startDate), asc(schema.onboarding.id));
  const due: DueReminder[] = [];
  for (const r of rows) {
    const kind = reminderDue(today, r.startDate, { seven: r.sent7 !== null, two: r.sent2 !== null });
    // A welcome sent today is reminder enough for today; the 2-day reminder still goes out (it may be the last chance).
    if (kind === 7 && r.welcomeSentAt && churchDate(r.welcomeSentAt) >= today) continue;
    if (kind) due.push({ onboardingId: r.onboardingId, applicationId: r.applicationId, roleTitle: r.roleTitle, personName: r.personName, startDate: r.startDate, kind });
  }
  return due;
}

/**
 * E08-REQ-51: takes the reminder for this onboarding, only while it is still unsent and the hire still has an Open
 * task due by the start date (re-checked here, under the row's update). False when another run took it first or the
 * tasks were finished meanwhile. Roll the transaction back to give the claim up (a template or address problem).
 */
export async function claimReminderTx(tx: Tx, onboardingId: string, kind: ReminderKind, now: Date): Promise<boolean> {
  const column = kind === 7 ? schema.onboarding.reminder7SentAt : schema.onboarding.reminder2SentAt;
  const claimed = await tx
    .update(schema.onboarding)
    .set(kind === 7 ? { reminder7SentAt: now, updatedAt: now } : { reminder2SentAt: now, updatedAt: now })
    .where(
      and(
        eq(schema.onboarding.id, onboardingId),
        eq(schema.onboarding.status, "active"),
        isNull(column),
        // Re-checked under the claim: still hired and not archived since the day's list was read.
        sql`exists (select 1 from ${schema.application} a inner join ${person} p on p.id = a.person_id where a.id = ${schema.onboarding.applicationId} and a.outcome = 'hired' and p.archived_at is null)`,
        exists(
          tx
            .select({ one: sql`1` })
            .from(schema.onboardingTask)
            .where(
              openTaskDueByStart,
            ),
        ),
      ),
    )
    .returning({ id: schema.onboarding.id });
  return claimed.length === 1;
}

