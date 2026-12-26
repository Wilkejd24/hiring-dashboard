// The hires whose onboarding is not ready, and whose tasks are due.

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { addDays } from "./start-date";

/** Story 8.7 (E08-REQ-47, 48): one hire whose onboarding is not Ready. */
export type OnboardingNeedsYou = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  name: string;
  startDate: string;
  /** The start date has passed. */
  started: boolean;
  /** Open tasks (any assignee) due within 7 days or overdue: "N tasks due this week". */
  dueThisWeek: number;
  /** Of those, the staff tasks assigned to this user or to the hiring manager role: "Onboarding task due" (E08-REQ-47). */
  mine: number;
};

/** A task that is this person's to do, as their "Needs you today" row counts it. */
export const isMyTask = (t: { assigneeKind: string; assigneeUserId: string | null }, userId: string) => t.assigneeKind === "hiring_manager" || (t.assigneeKind === "user" && t.assigneeUserId === userId);

/**
 * E08-REQ-47, 48: the active onboardings that are not Ready (an Open task due on or before the start date), soonest
 * start first, with how many Open tasks fall due within 7 days of `today` (church date) or are overdue. Archived
 * people are left out; the role's status does not matter (E08-REQ-55, 56). Reads only; nothing here uses a rating.
 */
export async function onboardingNeedsYouTx(tx: Tx, userId: string, today: string): Promise<OnboardingNeedsYou[]> {
  const onboardings = await tx
    .select({
      id: schema.onboarding.id,
      applicationId: schema.onboarding.applicationId,
      startDate: schema.onboarding.startDate,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      name: person.name,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.onboarding.status, "active"), eq(schema.application.outcome, "hired"), isNull(person.archivedAt)))
    .orderBy(asc(schema.onboarding.startDate), asc(schema.onboarding.id));
  if (onboardings.length === 0) return [];
  const tasks = await tx
    .select({
      onboardingId: schema.onboardingTask.onboardingId,
      dueDate: schema.onboardingTask.dueDate,
      assigneeKind: schema.onboardingTask.assigneeKind,
      assigneeUserId: schema.onboardingTask.assigneeUserId,
    })
    .from(schema.onboardingTask)
    .where(and(eq(schema.onboardingTask.state, "open"), inArray(schema.onboardingTask.onboardingId, onboardings.map((o) => o.id))));
  const weekEnd = addDays(today, 7);
  const rows: OnboardingNeedsYou[] = [];
  for (const o of onboardings) {
    const open = tasks.filter((t) => t.onboardingId === o.id);
    if (!open.some((t) => t.dueDate <= o.startDate)) continue; // Ready
    const week = open.filter((t) => t.dueDate <= weekEnd);
    const mine = week.filter((t) => isMyTask(t, userId));
    rows.push({ applicationId: o.applicationId, roleId: o.roleId, roleTitle: o.roleTitle, name: o.name, startDate: o.startDate, started: o.startDate < today, dueThisWeek: week.length, mine: mine.length });
  }
  return rows;
}
