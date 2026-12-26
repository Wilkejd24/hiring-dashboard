import { and, asc, eq, gte, isNull, ne, or } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/**
 * Story 20.3: a person's own onboarding tasks. Both reads are bound to "assigned to me" on an active onboarding of a
 * hire who is not archived, and select only what the owner may be told: the task, and the hire's name, role title and
 * start date. Neither checks a permission: callers reach them through `data/access/my-tasks.ts`.
 */

/** How long a finished task stays on the owner's list. */
export const DONE_SHOWN_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The rules every one of these reads shares. Cancelled, archived, reassigned or skipped: no row. */
const mine = (userId: string) =>
  and(
    eq(schema.onboardingTask.assigneeKind, "user"),
    eq(schema.onboardingTask.assigneeUserId, userId),
    ne(schema.onboardingTask.state, "skipped"),
    eq(schema.onboarding.status, "active"),
    eq(schema.application.outcome, "hired"),
    isNull(person.archivedAt),
  );

/** The open tasks and those done lately, soonest due first. `roleId` is for the limited-role rule and goes no further. */
export function myTaskRowsTx(tx: Tx, userId: string, now: Date) {
  return tx
    .select({
      id: schema.onboardingTask.id,
      title: schema.onboardingTask.title,
      details: schema.onboardingTask.details,
      dueDate: schema.onboardingTask.dueDate,
      state: schema.onboardingTask.state,
      doneAt: schema.onboardingTask.doneAt,
      hireName: person.name,
      roleTitle: schema.role.title,
      startDate: schema.onboarding.startDate,
      roleId: schema.role.id,
    })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(
      and(
        mine(userId),
        or(eq(schema.onboardingTask.state, "open"), and(eq(schema.onboardingTask.state, "done"), gte(schema.onboardingTask.doneAt, new Date(now.getTime() - DONE_SHOWN_DAYS * DAY_MS)))),
      ),
    )
    .orderBy(asc(schema.onboardingTask.dueDate), asc(schema.onboarding.startDate), asc(schema.onboardingTask.position), asc(schema.onboardingTask.id));
}

/**
 * Locks the task's onboarding, as every change to a task does, then asks again whether it is this person's: a
 * reassignment or cancellation that committed while this waited is seen. Null for anyone else's and for an unknown id.
 */
export async function lockMyTaskTx(tx: Tx, taskId: string, userId: string): Promise<{ onboardingId: string; roleId: string } | null> {
  const [ref] = await tx.select({ onboardingId: schema.onboardingTask.onboardingId }).from(schema.onboardingTask).where(eq(schema.onboardingTask.id, taskId));
  if (!ref) return null;
  await tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.id, ref.onboardingId)).for("update");
  const [row] = await tx
    .select({ onboardingId: schema.onboarding.id, roleId: schema.application.roleId })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.onboardingTask.id, taskId), mine(userId)));
  return row ?? null;
}
