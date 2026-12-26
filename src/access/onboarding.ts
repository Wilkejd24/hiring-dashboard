import { fieldErrors } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { addTaskTx, editTaskTx, markTaskDoneTx, skipTaskTx, type TaskChange } from "@/src/hiring/onboarding-tasks";
import {
  cancelOnboardingSchema,
  checklistTaskSchema,
  doneTaskSchema,
  skipTaskSchema,
  startOnboardingSchema,
} from "@/src/hiring/onboarding-task-input";
import { cancelOnboardingTx, startOnboardingTx, type OnboardingCancelled, type OnboardingStarted } from "@/src/hiring/onboarding";
import {
  changeStartDateSchema,
  changeStartDateTx,
  getOnboardingTx,
  hirePrepTx,
  type HirePrep,
  type OnboardingSummary,
  type StartDateChange,
} from "@/src/hiring/hire-start-date";
import { getOnboardingViewTx, type OnboardingView } from "@/src/hiring/onboarding-view";
import {
  markWelcomeSentTx,
  saveWelcomeDetailsTx,
  welcomeDetailsSchema,
  welcomeSendContextTx,
  type WelcomeSaved,
} from "@/src/hiring/onboarding-welcome";
import { taskApplicationIdTx } from "@/src/hiring/onboarding-lock";
import { previewContextTx, welcomeViewTx, type WelcomeView } from "@/src/hiring/hire-page";
import { hireTasksTx, type HireTaskView } from "@/src/hiring/new-hire-task-views";
import { activeWelcomeTemplateTx, ensureWelcomeTemplateTx } from "@/src/comms/templates";
import { fillInValues, fillTemplate, unfilledFillIns } from "@/src/comms/fill-ins";
import { HiringInputError } from "@/src/hiring/errors";
import { applicantLinkAlive } from "@/src/hiring/model";
import { formatLongDay } from "@/src/hiring/start-date";
import { canEmailLinks, emailLinkTx, sendAfterResponse, type LinkEmail } from "./applicant";
import { SystemMessageInputError, type QueuedSystemMessage } from "./messages";
import type { Permission } from "@/src/identity/permissions";
import { can } from "@/src/identity/permissions";
import type * as z from "zod";
import type { Tx } from "@/src/platform/db";
import { getDb } from "@/src/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, withAccess, type Actor } from "./index";
import { canSee, roleScopeTx } from "./role-limit";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Onboarding through the data access layer (Epic 8, AD-4, INV-9). Story 8.1 holds the start date; stories 8.4 to 8.7
 * add the checklist, the welcome and the new hire's details here. Audit details hold ids, enums and counts only.
 * Changes need `onboarding.manage` (hiring manager and admin); interviewers read the section and may tick a task assigned to them.
 */

const CHANGE_ACTION = "onboarding.start_date_changed";

/**
 * E08-REQ-03, 04, 06: what the Hired dialog needs: the minors check, an earlier hire of the same person, the role's
 * status and how many applications a close-out would decline. A read for a user who may move applications; it
 * records no event of its own (the profile's `application.viewed` covers the view).
 */
export async function getHirePrep(actor: Actor | null, applicationId: string): Promise<ActionResult<HirePrep & { opensOnboarding: boolean }>> {
  const refused = await permissionFirst<HirePrep & { opensOnboarding: boolean }>(actor, "application.move", "application.viewed", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const prep = await getDb().transaction(async (tx) => {
    const found = await hirePrepTx(tx, applicationId);
    // Epic 16 story 2: an earlier hire in a role the user can't see is not mentioned.
    if (found?.priorHire && actor?.kind === "user" && !canSee(await roleScopeTx(tx, actor), found.priorHire.roleId)) return { ...found, priorHire: null };
    return found;
  });
  // Story 19.22: whether the person can go on to the hire's onboarding.
  return prep ? ok({ ...prep, opensOnboarding: actor?.kind === "user" && can(actor, "onboarding.view") }) : fail("not_found", APPLICATION_NOT_FOUND);
}

/**
 * E08-REQ-08: the start date the profile header shows. Needs `candidate.view`; no event of its own (the profile's
 * `application.viewed` covers the view). Null when the application has no onboarding.
 */
export async function getOnboardingSummary(actor: Actor | null, applicationId: string): Promise<OnboardingSummary | null> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => getOnboardingTx(tx, applicationId));
}

/**
 * E08-REQ-07, 09, 55, 56: moves a Hired application's start date, with a reason. Event
 * `onboarding.start_date_changed` with `{applicationId, daysMoved}`; the same date records nothing. An archived
 * application is refused; a legal hold and the role's status do not matter.
 */
export async function changeStartDate(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
): Promise<ActionResult<{ changed: boolean; startDate: string }>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ changed: boolean; startDate: string }>(actor, "onboarding.manage", CHANGE_ACTION, record);
  if (refused) return refused;
  const parsed = changeStartDateSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    let same: StartDateChange | null = null;
    const done = await withAccess<StartDateChange | null>(
      actor,
      { permission: "onboarding.manage", action: CHANGE_ACTION, record, details: (r) => ({ applicationId: r.applicationId, daysMoved: r.daysMoved }) },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const r = await changeStartDateTx(tx, applicationId, a.userId, parsed.data.startDate, parsed.data.reason);
        if (r && !r.changed) {
          same = r;
          return null;
        }
        return r;
      },
    );
    const value: StartDateChange | null = done ?? same;
    return value ? ok({ changed: value.changed, startDate: value.to }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E08-REQ-28, 31: the Onboarding section. `candidate.view` (interviewers too, read-only); managers also get the
 * templates and staff the dialogs need. No event of its own: the profile's `application.viewed` covers the view.
 */
export async function getOnboarding(actor: Actor | null, applicationId: string): Promise<OnboardingView | null> {
  const a = await assertAccess(actor, { permission: "onboarding.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  const manage = a.kind === "user" && can(a, "onboarding.manage");
  return getDb().transaction((tx) => getOnboardingViewTx(tx, applicationId, manage));
}

export type HirePagePreview = { roleId: string; welcome: WelcomeView; tasks: HireTaskView[]; sent: boolean };

/**
 * Story 20.1, "See their page": the new hire's page as they will see it, before or after the welcome is sent. Needs
 * `onboarding.manage` on an application the user may see (limited roles). It reads the same view the hire's link
 * opens, without that link: nothing is issued, ended or marked opened, and no task or detail can be written here.
 * No event of its own, like `getOnboarding`. Null when there is no page to show.
 */
export async function getHirePagePreview(actor: Actor | null, applicationId: string): Promise<HirePagePreview | null> {
  await assertAccess(actor, { permission: "onboarding.manage", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  return getDb().transaction(async (tx) => {
    const welcome = await welcomeViewTx(tx, applicationId, { beforeSent: true });
    const context = welcome ? await previewContextTx(tx, applicationId) : null;
    return welcome && context ? { ...context, welcome, tasks: await hireTasksTx(tx, applicationId) } : null;
  });
}

/**
 * One change to an onboarding: permission first (a refusal is recorded), then validation, then the change inside the
 * access transaction. An archived application is refused (E08-REQ-55); a legal hold, the role's status and the
 * start date do not matter (E08-REQ-55, 56).
 */
async function change<R, I, T>(
  actor: Actor | null,
  opts: {
    permission: Permission;
    action: string;
    record: { type: string; id: string };
    schema: z.ZodType<I>;
    input: unknown;
    run: (tx: Tx, input: I, userId: string, canManage: boolean) => Promise<R | null>;
    applicationId: (tx: Tx) => Promise<string | null>;
    details: (r: R) => Record<string, unknown>;
    result: (r: R) => T;
  },
): Promise<ActionResult<T>> {
  const refused = await permissionFirst<T>(actor, opts.permission, opts.action, opts.record);
  if (refused) return refused;
  const parsed = opts.schema.safeParse(opts.input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  try {
    const done = await withAccess<R | null>(
      actor,
      { permission: opts.permission, action: opts.action, record: opts.record, details: opts.details },
      async (tx, a) => {
        const applicationId = await opts.applicationId(tx);
        if (!applicationId) return null;
        await assertNotArchivedTx(tx, applicationId);
        return opts.run(tx, parsed.data, a.userId, can(a, "onboarding.manage"));
      },
    );
    return done ? ok(opts.result(done)) : fail("not_found", ONBOARDING_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

const ONBOARDING_NOT_FOUND = "This onboarding isn't available. Reload the page.";
const forApplication = (applicationId: string) => async () => (applicationIdSchema.safeParse(applicationId).success ? applicationId : null);
const forTask = (taskId: string) => (tx: Tx) => taskApplicationIdTx(tx, taskId);
const taskDetails = (r: TaskChange) => ({ onboardingId: r.onboardingId, taskId: r.taskId, change: r.change });

/** E08-REQ-22..24: Start onboarding from a template. Event `onboarding.started` (`applicationId`, `templateId`, `taskCount`, `leftOut`). */
export function startOnboarding(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ taskCount: number; leftOut: number }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.started",
    record: { type: "application", id: applicationId },
    schema: startOnboardingSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => startOnboardingTx(tx, applicationId, userId, i.templateId),
    details: (r: OnboardingStarted) => ({ applicationId: r.applicationId, templateId: r.templateId, taskCount: r.taskCount, leftOut: r.leftOut }),
    result: (r) => ({ taskCount: r.taskCount, leftOut: r.leftOut }),
  });
}

/** E08-REQ-25: adds a task to one person's checklist. Event `onboarding.task.updated` (`change: "added"`). */
export function addOnboardingTask(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.task.updated",
    record: { type: "application", id: applicationId },
    schema: checklistTaskSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => addTaskTx(tx, applicationId, userId, i),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/** E08-REQ-25: edits or reassigns one task. Event `onboarding.task.updated` (`change: "edited" | "reassigned"`). */
export function editOnboardingTask(actor: Actor | null, taskId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.task.updated",
    record: { type: "onboarding_task", id: taskId },
    schema: checklistTaskSchema,
    input,
    applicationId: forTask(taskId),
    run: (tx, i, userId) => editTaskTx(tx, taskId, userId, i),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/** E08-REQ-25, 26: skips (removes) one task with a reason; it stays on the list as Skipped. Event `onboarding.task.updated` (`change: "skipped"`). */
export function skipOnboardingTask(actor: Actor | null, taskId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.task.updated",
    record: { type: "onboarding_task", id: taskId },
    schema: skipTaskSchema,
    input,
    applicationId: forTask(taskId),
    run: (tx, i, userId) => skipTaskTx(tx, taskId, userId, i.reason),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/**
 * E08-REQ-26, 27: marks one task Done. Allowed to any viewer for the permission check; the rule (the assignee, or
 * a user with `onboarding.manage`; a New hire task needs a manager and a note) is the domain's. Event
 * `onboarding.task.updated` (`change: "done"`).
 */
export function completeOnboardingTask(actor: Actor | null, taskId: string, input: unknown): Promise<ActionResult<{ taskId: string }>> {
  return change(actor, {
    permission: "onboarding.view",
    action: "onboarding.task.updated",
    record: { type: "onboarding_task", id: taskId },
    schema: doneTaskSchema,
    input,
    applicationId: forTask(taskId),
    run: (tx, i, userId, canManage) => markTaskDoneTx(tx, taskId, userId, canManage, i.note),
    details: taskDetails,
    result: (r: TaskChange) => ({ taskId: r.taskId }),
  });
}

/** E08-REQ-30: cancels onboarding with a reason; tasks are kept. Event `onboarding.cancelled`. */
export function cancelOnboarding(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ cancelled: true }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.cancelled",
    record: { type: "application", id: applicationId },
    schema: cancelOnboardingSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => cancelOnboardingTx(tx, applicationId, userId, i.reason),
    details: (r: OnboardingCancelled) => ({ applicationId: r.applicationId, onboardingId: r.onboardingId }),
    result: () => ({ cancelled: true as const }),
  });
}

/** E08-REQ-33: keeps the welcome details. Event `onboarding.welcome.saved` (`applicationId`, `onboardingId`). */
export function saveWelcomeDetails(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ saved: true }>> {
  return change(actor, {
    permission: "onboarding.manage",
    action: "onboarding.welcome.saved",
    record: { type: "application", id: applicationId },
    schema: welcomeDetailsSchema,
    input,
    applicationId: forApplication(applicationId),
    run: (tx, i, userId) => saveWelcomeDetailsTx(tx, applicationId, userId, i),
    details: (r: WelcomeSaved) => ({ applicationId: r.applicationId, onboardingId: r.onboardingId }),
    result: () => ({ saved: true as const }),
  });
}

export const NO_EMAIL_FOR_WELCOME = "This person has no email address, so the welcome can't be sent. Add one first.";
export const EMAIL_NOT_CONFIGURED = "The dashboard can't email links right now. Try again later.";
/** Sending the welcome again is refused for this long after a send, so a double click sends one email. */
export const WELCOME_RESEND_SECONDS = 30;
export const WELCOME_JUST_SENT = "The welcome was just sent. Wait a moment before sending it again.";
export const WELCOME_TEMPLATE_MISSING = "There is no active Welcome template. Add or restore one in Settings → Templates.";

/**
 * E08-REQ-34, 35, 58: emails the new hire their private welcome link from the active Welcome template (recorded
 * as a `welcome` message, the link kept out of the stored copy; a fresh link each time, so a re-send replaces the
 * old one once it is opened). Needs an email address and a template whose fill-ins can all be filled. The email
 * goes out after the response. Event `onboarding.welcome.sent` (`applicationId`, `messageId`), beside
 * `message.created` and `applicant_link.issued`.
 */
export async function sendWelcome(actor: Actor | null, applicationId: string): Promise<ActionResult<{ messageId: string }>> {
  const action = "onboarding.welcome.sent";
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<{ messageId: string }>(actor, "onboarding.manage", action, record);
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", ONBOARDING_NOT_FOUND);
  if (!canEmailLinks()) return fail("email_unavailable", EMAIL_NOT_CONFIGURED);
  let queued: QueuedSystemMessage | null = null;
  try {
    const done = await withAccess<{ messageId: string } | null>(
      actor,
      { permission: "onboarding.manage", action, record, details: (r) => ({ applicationId, messageId: r.messageId }) },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const context = await welcomeSendContextTx(tx, applicationId, a.userId);
        if (!context) return null;
        // A second send at the same moment (a double click, two tabs) waits on the row lock and is refused here.
        if (context.welcomeSentAt && Date.now() - context.welcomeSentAt.getTime() < WELCOME_RESEND_SECONDS * 1000) {
          throw new HiringInputError("welcome_just_sent", WELCOME_JUST_SENT);
        }
        await ensureWelcomeTemplateTx(tx);
        const template = await activeWelcomeTemplateTx(tx);
        if (!template) throw new HiringInputError("welcome_template_missing", WELCOME_TEMPLATE_MISSING);
        if (!applicantLinkAlive({ outcome: "hired", decidedAt: null, onboarding: { startDate: context.startDate, status: "active" } })) {
          throw new HiringInputError("link_expired", "The start date was more than 30 days ago, so a welcome link would not work. Change the start date first.");
        }
        if (!template.body.includes("{welcome link}")) {
          throw new HiringInputError("template_no_link", "The Welcome template has no {welcome link}, so the new hire couldn't open their page. Add it in Settings → Templates.");
        }
        const base = { personName: context.personName, roleTitle: context.roleTitle, senderName: context.senderName, startDate: formatLongDay(context.startDate) };
        const subject = fillTemplate(template.subject, fillInValues(base));
        const stillOpen = unfilledFillIns(subject);
        const email: LinkEmail = {
          kind: "welcome",
          subject,
          body: (url) => {
            const body = fillTemplate(template.body, fillInValues({ ...base, welcomeLink: url }));
            stillOpen.push(...unfilledFillIns(body));
            return body;
          },
          actor: "system",
        };
        const sent = await emailLinkTx(tx, { applicationId, roleTitle: context.roleTitle }, "welcome", email);
        if (!sent) throw new HiringInputError("no_email", NO_EMAIL_FOR_WELCOME);
        if (stillOpen.length > 0) {
          throw new HiringInputError("template_unfilled", `The Welcome template has text in braces that can't be filled in: ${[...new Set(stillOpen)].join(", ")}. Fix it in Settings → Templates.`);
        }
        await markWelcomeSentTx(tx, context.onboardingId);
        queued = sent.queued;
        return { messageId: sent.queued.messageId };
      },
    );
    if (!done) return fail("not_found", ONBOARDING_NOT_FOUND);
    sendAfterResponse([queued]);
    return ok(done);
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The welcome email is too long or has line breaks in its subject. Shorten the Welcome template in Settings → Templates.");
    return hiringResult(error);
  }
}
