import { z } from "zod";
import { churchDate } from "@/data/core/church-date";
import { getOnboardingViewTx, type OnboardingView } from "@/data/hiring/onboarding-view";
import { markQuickWordReadTx, quickWordAnswersTx, type QuickWordAnswer } from "@/data/hiring/quick-word";
import { quickWordKeys } from "@/data/hiring/quick-word-model";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { isMyTask } from "@/data/hiring/onboarding-needs-you";
import { lateTaskRowsTx, newHireHeaderTx, newHireRowsTx, openedPageAtTx, type NewHireHeader, type NewHireRow } from "@/data/hiring/onboarding-staff";
import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { withAccess, withCountAccess, type Actor, type UserActor } from "./index";
import { lateLeavingTx } from "./offboarding-counts";
import { canSee, roleScopeTx } from "./role-limit";
import { hiringResult } from "./roles";

/**
 * Story 20.2: the Onboarding module through the data access layer. Both reads need `onboarding.view` and show only the hires the viewer may see (limited roles). Changes go through
 * `data/access/onboarding.ts`, as they did from the profile.
 */

export type NewHires = { current: NewHireRow[]; finished: NewHireRow[]; late: number; today: string };

/** The hires this person may see, and how many tasks are late among those still onboarding. */
async function visibleHiresTx(tx: Tx, a: UserActor, now: Date) {
  const scope = await roleScopeTx(tx, a);
  const rows = (await newHireRowsTx(tx, now)).filter((r) => canSee(scope, r.roleId, r.applicationId));
  const current = rows.filter((r) => !r.finished);
  return { rows, current, late: current.reduce((n, r) => n + r.late.length, 0) };
}

/** The menu's number beside New hires: the list's late tasks, for those who manage onboarding, and late leaving steps for those who may see them. */
export function countLateTasksForMenu(actor: Actor | null, now: Date = new Date()): Promise<number> {
  return withCountAccess(actor, { permission: "onboarding.view", action: "onboarding.menu_counted", record: { type: "onboarding" } }, async (tx, a) => {
    const leaving = (await lateLeavingTx(tx, a, churchDate(now), now)).length;
    return leaving + (can(a, "onboarding.manage") ? (await visibleHiresTx(tx, a, now)).late : 0);
  });
}

/**
 * Home's late row (story 19.26): the same late tasks, less those the person's own rows of "Needs you today" already
 * hold: the tasks listed one by one, and their own tasks of a hire who has a row.
 */
export function countLateTasksForHome(actor: Actor | null, listed: { taskIds: string[]; applicationIds: string[] }, now: Date = new Date()): Promise<number> {
  return withCountAccess(actor, { permission: "onboarding.view", action: "onboarding.menu_counted", record: { type: "onboarding" } }, async (tx, a) => {
    const taskIds = new Set(listed.taskIds);
    const leaving = (await lateLeavingTx(tx, a, churchDate(now), now)).filter((id) => !taskIds.has(id)).length;
    if (!can(a, "onboarding.manage")) return leaving;
    const { current } = await visibleHiresTx(tx, a, now);
    const late = await lateTaskRowsTx(tx, current.map((r) => r.applicationId), churchDate(now));
    const rowFor = new Set(listed.applicationIds);
    return leaving + late.filter((t) => !taskIds.has(t.id) && !(rowFor.has(t.applicationId) && isMyTask(t, a.userId))).length;
  });
}

/** The New hires list. Event `onboarding.list_viewed`. */
export function listNewHires(actor: Actor | null, now: Date = new Date()): Promise<NewHires> {
  return withAccess<NewHires>(actor, { permission: "onboarding.view", action: "onboarding.list_viewed", record: { type: "onboarding" } }, async (tx, a) => {
    const { rows, current, late } = await visibleHiresTx(tx, a, now);
    return {
      current,
      // The most recent start first: the ones someone is likeliest to look for.
      finished: rows.filter((r) => r.finished).reverse(),
      late,
      today: churchDate(now),
    };
  });
}

export type NewHire = NewHireHeader & {
  view: OnboardingView;
  openedPageAt: Date | null;
  /** Here only by an invitation to interview in a limited role: reads it, changes nothing. */
  invitedOnly: boolean;
  /** "A quick word" (story 20.4). Null for someone who is here only by an invitation. */
  answers: QuickWordAnswer[] | null;
};

/**
 * One hire's page. Null for an application with no onboarding; a hire in a limited role the viewer may not see is
 * refused by `withAccess`, and the page answers both the same way. Event `onboarding.person_viewed`.
 */
export async function getNewHire(actor: Actor | null, applicationId: string, now: Date = new Date()): Promise<NewHire | null> {
  return withAccess<NewHire | null>(
    actor,
    { permission: "onboarding.view", action: "onboarding.person_viewed", record: { type: "application", id: applicationId } },
    async (tx, a) => {
      if (!z.uuid().safeParse(applicationId).success) return null;
      const header = await newHireHeaderTx(tx, applicationId);
      if (!header) return null;
      const invitedOnly = (await roleScopeTx(tx, a)).hiddenRoleIds.has(header.roleId);
      const manage = !invitedOnly && !header.archived && can(a, "onboarding.manage");
      const view = await getOnboardingViewTx(tx, applicationId, manage, now);
      if (!view) return null;
      return { ...header, view, openedPageAt: await openedPageAtTx(tx, applicationId), invitedOnly, answers: invitedOnly ? null : await quickWordAnswersTx(tx, applicationId) };
    },
  );
}

const readSchema = z.object({ applicationId: z.uuid(), question: z.enum(quickWordKeys), answeredAt: z.iso.datetime() });
const ANSWER_GONE = "That answer isn’t there any more. Reload the page.";

/**
 * "Mark as read" on the person page (story 20.4): clears the "Needs you" line for everyone who runs the onboarding.
 * Event `onboarding.answer_read`, ids only.
 */
export async function markAnswerRead(actor: Actor | null, raw: unknown, now: Date = new Date()): Promise<ActionResult<{ done: true }>> {
  const parsed = readSchema.safeParse(raw);
  if (!parsed.success) return fail("invalid_input", ANSWER_GONE);
  const { applicationId, question, answeredAt } = parsed.data;
  try {
    const done = await withAccess<{ onboardingId: string } | null>(
      actor,
      { permission: "onboarding.manage", action: "onboarding.answer_read", record: { type: "application", id: applicationId }, details: (r) => ({ applicationId, onboardingId: r.onboardingId }) },
      (tx) => markQuickWordReadTx(tx, applicationId, question, new Date(answeredAt), now),
    );
    return done ? ok({ done: true }) : fail("not_found", ANSWER_GONE);
  } catch (error) {
    return hiringResult(error);
  }
}
