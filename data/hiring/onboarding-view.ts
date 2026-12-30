// Reads the Onboarding section of a candidate's profile.

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { seesOnlyTasks } from "@/data/identity/permissions";
import { accessColumns, whoSeesOnlyTasks } from "@/data/identity/who-can";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { person, user } from "@/data/core/schema";
import { assigneeKinds, hireTaskKinds } from "./onboarding-template-model";
import type { Gives } from "./onboarding-gives";
import type { FitAnswers, FitTask } from "./onboarding-fits";
import { readiness, type Readiness, type TaskState } from "./onboarding-model";
import * as schema from "./schema";

export type TaskView = {
  id: string;
  title: string;
  details: string | null;
  assigneeKind: (typeof assigneeKinds)[number];
  assigneeUserId: string | null;
  /** "Hiring manager", "New hire" or the staff member's name. */
  assigneeName: string;
  hireTaskKind: (typeof hireTaskKinds)[number] | null;
  /** Story 26.10: what ticking it gives. The note written with it is only in "What we gave". */
  gives: Gives | null;
  dueDate: string;
  state: TaskState;
  overdue: boolean;
  doneAt: Date | null;
  /** Null for a task the new hire finished themselves. */
  doneByName: string | null;
  doneNote: string | null;
  skipReason: string | null;
  skippedByName: string | null;
  /** The file to read, unless its copy was removed. */
  file: { id: string; fileName: string; byteSize: number } | null;
};

export type WelcomeDetails = {
  arrivalTime: string | null;
  place: string | null;
  contactUserId: string | null;
  contactName: string | null;
  bring: string | null;
  schedule: { time: string; title: string }[];
  note: string | null;
  noteFromUserId: string | null;
  noteFromName: string | null;
  buddyUserId: string | null;
  buddyName: string | null;
  supervisorUserId: string | null;
  supervisorName: string | null;
  sentAt: Date | null;
};

export type OnboardingView = {
  onboardingId: string;
  /** Story 8.5: the welcome details and when the welcome was last sent. */
  welcome: WelcomeDetails;
  /** The person's email address exists (Send welcome needs one). */
  hasEmail: boolean;
  startDate: string;
  status: "not_started" | "active" | "cancelled";
  templateName: string | null;
  cancel: { at: Date; byName: string | null; reason: string } | null;
  tasks: TaskView[];
  readiness: Readiness;
  today: string;
  /** For the Start dialog (managers, before it is started): active templates, and the Staff people each would give a task. */
  templates: { id: string; name: string; staffOwners: string[]; steps: FitTask[] }[];
  /** For the Start dialog: whether the role works with minors, which adds and keeps steps. */
  worksWithMinors: boolean;
  /** Story 26.9: what "Start onboarding" was told; null when it was not asked. */
  fits: FitAnswers | null;
  /** For the task dialog (managers): anyone active. `isStaff` has no part in hiring (story 20.3). */
  staff: { id: string; name: string; isStaff: boolean }[];
  /** For the first-day contact (managers): anyone active. */
  contacts: { id: string; name: string }[];
};

/** E08-REQ-28, 29, 31: the Onboarding section. `forManager` adds what only the dialogs need. */
export async function getOnboardingViewTx(tx: Tx, applicationId: string, forManager: boolean, now: Date = new Date()): Promise<OnboardingView | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [ob] = await tx
    .select({
      id: schema.onboarding.id,
      startDate: schema.onboarding.startDate,
      status: schema.onboarding.status,
      templateId: schema.onboarding.templateId,
      cancelledAt: schema.onboarding.cancelledAt,
      cancelledBy: schema.onboarding.cancelledBy,
      cancelReason: schema.onboarding.cancelReason,
      arrivalTime: schema.onboarding.arrivalTime,
      place: schema.onboarding.place,
      contactUserId: schema.onboarding.contactUserId,
      bring: schema.onboarding.bring,
      schedule: schema.onboarding.schedule,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
      note: schema.onboarding.note,
      noteFromUserId: schema.onboarding.noteFromUserId,
      buddyUserId: schema.onboarding.buddyUserId,
      supervisorUserId: schema.onboarding.supervisorUserId,
      email: person.email,
      fits: schema.onboarding.fits,
      worksWithMinors: schema.role.worksWithMinors,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(eq(schema.onboarding.applicationId, applicationId));
  if (!ob) return null;
  const rows = await tx
    .select()
    .from(schema.onboardingTask)
    .where(eq(schema.onboardingTask.onboardingId, ob.id))
    .orderBy(asc(schema.onboardingTask.dueDate), asc(schema.onboardingTask.position));
  const userIds = new Set<string>();
  for (const r of rows) for (const id of [r.assigneeUserId, r.doneBy, r.skippedBy]) if (id) userIds.add(id);
  if (ob.cancelledBy) userIds.add(ob.cancelledBy);
  for (const id of [ob.contactUserId, ob.noteFromUserId, ob.buddyUserId, ob.supervisorUserId]) if (id) userIds.add(id);
  const names = new Map(
    userIds.size ? (await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, [...userIds]))).map((u) => [u.id, u.name] as const) : [],
  );
  const fileIds = rows.flatMap((r) => r.companyFileId ?? []);
  const files = new Map(
    fileIds.length
      ? (
          await tx
            .select({ id: schema.companyFile.id, fileName: schema.companyFile.fileName, byteSize: schema.companyFile.byteSize })
            .from(schema.companyFile)
            .where(and(inArray(schema.companyFile.id, fileIds), isNull(schema.companyFile.removedAt)))
        ).map((f) => [f.id, f] as const)
      : [],
  );
  const today = churchDate(now);
  const tasks: TaskView[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    details: r.details,
    assigneeKind: r.assigneeKind,
    assigneeUserId: r.assigneeUserId,
    assigneeName: r.assigneeKind === "new_hire" ? "New hire" : r.assigneeKind === "hiring_manager" ? "Hiring manager" : (names.get(r.assigneeUserId ?? "") ?? "Staff member"),
    hireTaskKind: r.hireTaskKind,
    gives: r.gives,
    dueDate: r.dueDate,
    state: r.state as TaskState,
    overdue: r.state === "open" && r.dueDate < today,
    doneAt: r.doneAt,
    doneByName: r.doneBy ? (names.get(r.doneBy) ?? null) : null,
    doneNote: r.doneNote,
    skipReason: r.skipReason,
    skippedByName: r.skippedBy ? (names.get(r.skippedBy) ?? null) : null,
    file: files.get(r.companyFileId ?? "") ?? null,
  }));
  let templateName: string | null = null;
  if (ob.templateId) {
    const [t] = await tx.select({ name: schema.onboardingTemplate.name }).from(schema.onboardingTemplate).where(eq(schema.onboardingTemplate.id, ob.templateId));
    templateName = t?.name ?? null;
  }
  const active =
    forManager && ob.status === "not_started"
      ? await tx
          .select({ id: schema.onboardingTemplate.id, name: schema.onboardingTemplate.name })
          .from(schema.onboardingTemplate)
          .where(sql`${schema.onboardingTemplate.retiredAt} is null`)
          .orderBy(asc(schema.onboardingTemplate.name))
      : [];
  // Story 20.3: starting from a template can give a Staff person a task, so the dialog names them.
  const owned = active.length
    ? await tx
        .select({ templateId: schema.onboardingTemplateTask.templateId, onlyIfMinors: schema.onboardingTemplateTask.onlyIfMinors, name: user.name, worksWithMinors: schema.role.worksWithMinors })
        .from(schema.onboardingTemplateTask)
        .innerJoin(user, and(eq(user.id, schema.onboardingTemplateTask.assigneeUserId), whoSeesOnlyTasks(), eq(user.active, true)))
        .innerJoin(schema.application, eq(schema.application.id, applicationId))
        .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
        .where(inArray(schema.onboardingTemplateTask.templateId, active.map((t) => t.id)))
        .orderBy(asc(user.name))
    : [];
  const steps = active.length
    ? await tx
        .select({ templateId: schema.onboardingTemplateTask.templateId, title: schema.onboardingTemplateTask.title, assigneeKind: schema.onboardingTemplateTask.assigneeKind, onlyIfMinors: schema.onboardingTemplateTask.onlyIfMinors, onlyFor: schema.onboardingTemplateTask.onlyFor })
        .from(schema.onboardingTemplateTask)
        .where(inArray(schema.onboardingTemplateTask.templateId, active.map((t) => t.id)))
        .orderBy(asc(schema.onboardingTemplateTask.dueDay), asc(schema.onboardingTemplateTask.position))
    : [];
  const templates = active.map((t) => ({
    ...t,
    steps: steps.filter((s) => s.templateId === t.id).map((s) => ({ title: s.title, assigneeKind: s.assigneeKind, onlyIfMinors: s.onlyIfMinors, onlyFor: s.onlyFor })),
    staffOwners: [...new Set(owned.filter((o) => o.templateId === t.id && (!o.onlyIfMinors || o.worksWithMinors)).map((o) => o.name))],
  }));
  const everyone =
    forManager && ob.status !== "cancelled"
      ? await tx.select({ id: user.id, name: user.name, ...accessColumns }).from(user).where(eq(user.active, true)).orderBy(asc(user.name))
      : [];
  const contacts = everyone.map(({ id, name }) => ({ id, name }));
  const staff = everyone.map((p) => ({ id: p.id, name: p.name, isStaff: seesOnlyTasks(p) }));
  return {
    onboardingId: ob.id,
    welcome: {
      arrivalTime: ob.arrivalTime ? ob.arrivalTime.slice(0, 5) : null,
      place: ob.place,
      contactUserId: ob.contactUserId,
      contactName: ob.contactUserId ? (names.get(ob.contactUserId) ?? null) : null,
      bring: ob.bring,
      schedule: ob.schedule,
      note: ob.note,
      noteFromUserId: ob.noteFromUserId,
      noteFromName: ob.noteFromUserId ? (names.get(ob.noteFromUserId) ?? null) : null,
      buddyUserId: ob.buddyUserId,
      buddyName: ob.buddyUserId ? (names.get(ob.buddyUserId) ?? null) : null,
      supervisorUserId: ob.supervisorUserId,
      supervisorName: ob.supervisorUserId ? (names.get(ob.supervisorUserId) ?? null) : null,
      sentAt: ob.welcomeSentAt,
    },
    hasEmail: Boolean(ob.email),
    startDate: ob.startDate,
    status: ob.status as OnboardingView["status"],
    templateName,
    cancel: ob.cancelledAt && ob.cancelReason ? { at: ob.cancelledAt, byName: ob.cancelledBy ? (names.get(ob.cancelledBy) ?? null) : null, reason: ob.cancelReason } : null,
    tasks,
    readiness: readiness(tasks, ob.startDate),
    today,
    templates,
    worksWithMinors: ob.worksWithMinors,
    fits: ob.fits,
    staff,
    contacts,
  };
}
