import { and, asc, eq, inArray, lt, max, ne } from "drizzle-orm";
import { auditEvent, person } from "@/data/core/schema";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { notArchivedSql } from "./archive";
import { isFinished, isOverdue, type TaskState } from "./onboarding-model";
import * as schema from "./schema";

/**
 * Story 20.2: the reads behind the Onboarding module. Each takes an open transaction and checks no permission: callers
 * reach them through `data/access/onboarding-staff.ts`, which applies the limited-role rule to what comes back.
 */

export type NextStep =
  | { kind: "start" }
  | { kind: "welcome" }
  | { kind: "task"; title: string; dueDate: string }
  | { kind: "none" };

export type NewHireRow = {
  applicationId: string;
  personId: string;
  name: string;
  roleId: string;
  roleTitle: string;
  startDate: string;
  /** Tasks not skipped. */
  total: number;
  done: number;
  /** Titles of the open tasks past their due date, oldest first. */
  late: string[];
  next: NextStep;
  finished: boolean;
};

/**
 * Everyone hired with a start date whose onboarding is not cancelled and who is not archived, soonest start first.
 * Two queries however many people there are. A withdrawn or declined application is not Hired, and a purged one is gone.
 */
export async function newHireRowsTx(tx: Tx, now: Date = new Date()): Promise<NewHireRow[]> {
  const hires = await tx
    .select({
      onboardingId: schema.onboarding.id,
      status: schema.onboarding.status,
      startDate: schema.onboarding.startDate,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      applicationId: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      personId: person.id,
      name: person.name,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.application.outcome, "hired"), ne(schema.onboarding.status, "cancelled"), notArchivedSql))
    .orderBy(asc(schema.onboarding.startDate), asc(person.name), asc(schema.application.id));
  if (hires.length === 0) return [];
  const tasks = await tx
    .select({
      onboardingId: schema.onboardingTask.onboardingId,
      title: schema.onboardingTask.title,
      state: schema.onboardingTask.state,
      dueDate: schema.onboardingTask.dueDate,
    })
    .from(schema.onboardingTask)
    .where(inArray(schema.onboardingTask.onboardingId, hires.map((h) => h.onboardingId)))
    .orderBy(asc(schema.onboardingTask.dueDate), asc(schema.onboardingTask.position));
  const byHire = new Map<string, typeof tasks>();
  for (const t of tasks) byHire.set(t.onboardingId, [...(byHire.get(t.onboardingId) ?? []), t]);
  const today = churchDate(now);
  return hires.map(({ onboardingId, status, welcomeSentAt, ...hire }) => {
    const list = (byHire.get(onboardingId) ?? []).map((t) => ({ ...t, state: t.state as TaskState }));
    const counted = list.filter((t) => t.state !== "skipped");
    const open = list.find((t) => t.state === "open");
    const finished = isFinished(hire.startDate, list.map((t) => t.state), today);
    // Nothing is asked for on someone who has finished, so a welcome is not offered months late.
    const next: NextStep = finished
      ? { kind: "none" }
      : status === "not_started"
        ? { kind: "start" }
        : !welcomeSentAt
          ? { kind: "welcome" }
          : open
            ? { kind: "task", title: open.title, dueDate: open.dueDate }
            : { kind: "none" };
    return {
      ...hire,
      total: counted.length,
      done: counted.filter((t) => t.state === "done").length,
      late: list.filter((t) => isOverdue(t, today)).map((t) => t.title),
      next,
      finished,
    };
  });
}

/** The open tasks past their due date of these hires, with who each is for. */
export async function lateTaskRowsTx(tx: Tx, applicationIds: string[], today: string) {
  if (applicationIds.length === 0) return [];
  return tx
    .select({ id: schema.onboardingTask.id, applicationId: schema.onboarding.applicationId, assigneeKind: schema.onboardingTask.assigneeKind, assigneeUserId: schema.onboardingTask.assigneeUserId })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .where(and(inArray(schema.onboarding.applicationId, applicationIds), eq(schema.onboardingTask.state, "open"), lt(schema.onboardingTask.dueDate, today)));
}

export type NewHireHeader = {
  applicationId: string;
  personId: string;
  name: string;
  email: string | null;
  roleId: string;
  roleTitle: string;
  archived: boolean;
};

/** Who the person page is about: a Hired application that has an onboarding row. Null otherwise. */
export async function newHireHeaderTx(tx: Tx, applicationId: string): Promise<NewHireHeader | null> {
  const [row] = await tx
    .select({
      applicationId: schema.application.id,
      personId: person.id,
      name: person.name,
      email: person.email,
      archivedAt: person.archivedAt,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.application.id, applicationId), eq(schema.application.outcome, "hired")));
  if (!row) return null;
  const { archivedAt, ...header } = row;
  return { ...header, archived: archivedAt !== null };
}

/**
 * When the new hire last opened their page, from what is already recorded: their page reads their tasks, which records
 * `new_hire.task_viewed` (once an hour per link). Their page only opens once the welcome is sent.
 */
export async function openedPageAtTx(tx: Tx, applicationId: string): Promise<Date | null> {
  const [row] = await tx
    .select({ at: max(auditEvent.occurredAt) })
    .from(auditEvent)
    .where(and(eq(auditEvent.recordId, applicationId), eq(auditEvent.action, "new_hire.task_viewed"), eq(auditEvent.outcome, "allowed")));
  return row?.at ?? null;
}
