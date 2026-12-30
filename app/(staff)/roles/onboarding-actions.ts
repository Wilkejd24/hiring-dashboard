"use server";

// Server actions for a hire's onboarding: start date, checklist tasks, welcome and cancelling.

import type { FitAnswers } from "@/data/hiring/onboarding-fits";
import {
  addOnboardingTask,
  cancelOnboarding,
  changeStartDate,
  completeOnboardingTask,
  editOnboardingTask,
  saveWelcomeDetails,
  skipOnboardingTask,
  startOnboarding,
} from "@/data/access/onboarding";
import { sendWelcome } from "@/data/access/onboarding-welcome-send";
import type { ActionResult } from "@/data/core/result";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

/** E08-REQ-07: ⋯ More → Change start date. */
export async function changeStartDateAction(applicationId: string, input: { startDate: string; reason: string }): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => changeStartDate(who, applicationId, input));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Epic 8 story 8.4: the Onboarding section's actions (E08-REQ-22..30). Each refreshes the profile. */
async function onboardingAction<T>(call: (who: Awaited<ReturnType<typeof actor>>) => Promise<ActionResult<T>>): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => call(who));
  if (result.ok) revalidateHiring();
  return bare(result);
}

export async function startOnboardingAction(applicationId: string, input: { templateId: string; fits: FitAnswers | null }): Promise<FormState> {
  return onboardingAction((who) => startOnboarding(who, applicationId, input));
}
export type ChecklistTaskForm = {
  title: string;
  details: string;
  assigneeKind: string;
  assigneeUserId: string;
  hireTaskKind: string;
  dueDate: string;
  /** Sent only when the file was changed in the dialog; null takes it off. */
  companyFileId?: string | null;
};
const taskInput = (i: ChecklistTaskForm) => ({ ...i, assigneeUserId: i.assigneeUserId || null, hireTaskKind: i.hireTaskKind || null });
export async function addOnboardingTaskAction(applicationId: string, input: ChecklistTaskForm): Promise<FormState> {
  return onboardingAction((who) => addOnboardingTask(who, applicationId, taskInput(input)));
}
export async function editOnboardingTaskAction(taskId: string, input: ChecklistTaskForm): Promise<FormState> {
  return onboardingAction((who) => editOnboardingTask(who, taskId, taskInput(input)));
}
export async function skipOnboardingTaskAction(taskId: string, input: { reason: string }): Promise<FormState> {
  return onboardingAction((who) => skipOnboardingTask(who, taskId, input));
}
export async function completeOnboardingTaskAction(taskId: string, input: { note?: string; givenNote?: string }): Promise<FormState> {
  return onboardingAction((who) => completeOnboardingTask(who, taskId, input));
}
export type WelcomeForm = {
  arrivalTime: string;
  place: string;
  contactUserId: string;
  bring: string;
  schedule: { time: string; title: string }[];
  note: string;
  noteFromUserId: string;
  buddyUserId: string;
  supervisorUserId: string;
};
export async function saveWelcomeDetailsAction(applicationId: string, input: WelcomeForm): Promise<FormState> {
  return onboardingAction((who) => saveWelcomeDetails(who, applicationId, input));
}
export async function sendWelcomeAction(applicationId: string): Promise<FormState> {
  return onboardingAction((who) => sendWelcome(who, applicationId));
}
export async function cancelOnboardingAction(applicationId: string, input: { reason: string }): Promise<FormState> {
  return onboardingAction((who) => cancelOnboarding(who, applicationId, input));
}
