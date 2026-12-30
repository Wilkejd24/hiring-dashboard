// Starts and cancels the onboarding of a hired application.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { jobHoldersTx } from "@/data/offboarding/jobs";
import { isJob } from "@/data/offboarding/step-kinds";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { TEMPLATE_GONE, compareTemplateTasks, type AssigneeKind } from "./onboarding-template-model";
import { ONBOARDING_ALREADY_STARTED } from "./onboarding-model";
import { addDays } from "./start-date";
import * as schema from "./schema";
import { lockByApplication, requireActive } from "./onboarding-lock";

export type OnboardingStarted = { applicationId: string; roleId: string; onboardingId: string; templateId: string; taskCount: number; leftOut: number };

export const BACKGROUND_CHECK_TITLE = "Background check";
/** A staff-owned template task with a title like this counts as the background check, so a second one is not added. */
const BACKGROUND_CHECK = /\bbackground[\s-]*check/i;
/** The new hire's own task never counts: someone on staff must be asked to confirm the check cleared. */
const isStaffCheck = (t: { title: string; assigneeKind: string }) => t.assigneeKind !== "new_hire" && BACKGROUND_CHECK.test(t.title);

/**
 * E08-REQ-22, 23, 24, AD-E8-2, AD-E8-3: copies the template's tasks onto the application, leaving out tasks whose
 * flags don't match the role, each due on the start date plus its due day. A second start is refused; a retired
 * or unknown template is refused. The copy keeps only `copied_from`; later template edits never change it.
 *
 * Hiring manager's decision of 2026-12-22: the background check is an onboarding task, not a hire gate. A role that
 * works with minors always gets one, due on or before the start date: the template's own staff task when it has one
 * (pulled back to the start date if it was due later), otherwise a "Background check" task for the hiring manager.
 */
export async function startOnboardingTx(tx: Tx, applicationId: string, actorUserId: string, templateId: string): Promise<OnboardingStarted | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) {
    // No onboarding row: not hired, or hired before start dates were asked for (set one first).
    if (!applicationIdSchema.safeParse(applicationId).success) return null;
    const [app] = await tx.select({ outcome: schema.application.outcome }).from(schema.application).where(eq(schema.application.id, applicationId));
    if (!app) return null;
    if (app.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
    throw new HiringInputError("no_start_date", "Set the start date first (⋯ More → Set start date).");
  }
  if (ob.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
  if (ob.status !== "not_started") throw new HiringInputError("onboarding_exists", ONBOARDING_ALREADY_STARTED);
  const [template] = await tx.select().from(schema.onboardingTemplate).where(eq(schema.onboardingTemplate.id, templateId));
  if (!template || template.retiredAt) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { templateId: TEMPLATE_GONE });
  const all = (await tx.select().from(schema.onboardingTemplateTask).where(eq(schema.onboardingTemplateTask.templateId, templateId))).sort(compareTemplateTasks);
  const kept = all.filter((t) => !t.onlyIfMinors || ob.worksWithMinors);
  const holders = await jobHoldersTx(tx);
  const assignee = (t: (typeof all)[number]): { assigneeKind: AssigneeKind; assigneeUserId: string | null } => {
    if (!isJob(t.assigneeKind)) return { assigneeKind: t.assigneeKind, assigneeUserId: t.assigneeUserId };
    const holder = holders.get(t.assigneeKind) ?? null;
    return { assigneeKind: holder ? "user" : "hiring_manager", assigneeUserId: holder };
  };
  const addCheck = ob.worksWithMinors && !kept.some(isStaffCheck);
  const copies = kept.map((t) => ({
    copiedFrom: t.id as string | null,
    title: t.title,
    details: t.details,
    // Story 26.2: a job's step goes to whoever holds it now, else to whoever runs the onboarding.
    ...assignee(t),
    hireTaskKind: t.hireTaskKind,
    companyFileId: t.companyFileId,
    dueDay: ob.worksWithMinors && isStaffCheck(t) ? Math.min(t.dueDay, 0) : t.dueDay,
  }));
  if (addCheck) {
    copies.push({ copiedFrom: null, title: BACKGROUND_CHECK_TITLE, details: null, assigneeKind: "hiring_manager", assigneeUserId: null, hireTaskKind: null, companyFileId: null, dueDay: 0 });
  }
  if (copies.length === 0) {
    throw new HiringInputError("invalid_input", "Check the highlighted fields.", { templateId: "This template has no tasks that apply to this role. Choose another or add tasks in Settings → Onboarding." });
  }
  const now = new Date();
  await tx.insert(schema.onboardingTask).values(
    copies.map(({ dueDay, ...t }, i) => ({
      ...t,
      id: uuidv7(),
      onboardingId: ob.id,
      position: i,
      dueDate: addDays(ob.startDate, dueDay),
    })),
  );
  await tx.update(schema.onboarding).set({ status: "active", templateId, updatedAt: now }).where(eq(schema.onboarding.id, ob.id));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "onboarding_started", fromValue: null, toValue: templateId });
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id, templateId, taskCount: copies.length, leftOut: all.length - kept.length };
}

export type OnboardingCancelled = { applicationId: string; roleId: string; onboardingId: string };

/** E08-REQ-30: cancels an active onboarding with a reason. Tasks are kept; the welcome link and reminders (8.5, 8.7) stop. */
export async function cancelOnboardingTx(tx: Tx, applicationId: string, actorUserId: string, reason: string): Promise<OnboardingCancelled | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) return null;
  requireActive(ob);
  const now = new Date();
  await tx
    .update(schema.onboarding)
    .set({ status: "cancelled", cancelledAt: now, cancelledBy: actorUserId, cancelReason: reason, updatedAt: now })
    .where(eq(schema.onboarding.id, ob.id));
  await appendHistoryTx(tx, { applicationId, actorUserId, kind: "onboarding_cancelled", fromValue: null, toValue: null, reason });
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id };
}
