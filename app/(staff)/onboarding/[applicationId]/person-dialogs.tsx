"use client";

// The dialogs the new hire's screen opens, one at a time, and which one is open.

import type { TemplateOption } from "@/data/access/messages";
import type { NewHire } from "@/data/access/onboarding-staff";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { cancelOnboardingAction, completeOnboardingTaskAction, skipOnboardingTaskAction } from "../../roles/onboarding-actions";
import { ChangeStartDateDialog } from "@/components/candidate/change-start-date-dialog";
import { SendMessageDialog } from "@/components/messages/send-message-dialog";
import { pageWarning, SendDialog } from "./welcome-editor";
import { GiveDialog } from "./give-dialog";
import { ReasonDialog, TaskDialog } from "../dialogs";
import { StartDialog } from "../start-dialog";

export type Open =
  | { kind: "start" | "add" | "cancel" | "welcome" | "note" | "date" }
  | { kind: "edit" | "skip" | "paper" | "give"; task: TaskView }
  | null;

export function PersonDialogs({
  dialog,
  close,
  hire,
  first,
  templates,
}: {
  dialog: Open;
  close: () => void;
  hire: NewHire;
  first: string;
  templates: TemplateOption[];
}) {
  const { view } = hire;
  const { startDate } = view;
  return (
    <>
      {dialog?.kind === "start" ? <StartDialog open onClose={close} applicationId={hire.applicationId} templates={view.templates} worksWithMinors={view.worksWithMinors} firstName={first} hireName={hire.name} /> : null}
      {dialog?.kind === "add" ? <TaskDialog open onClose={close} applicationId={hire.applicationId} task={null} staff={view.staff} startDate={startDate} hireName={hire.name} /> : null}
      {dialog?.kind === "edit" ? <TaskDialog open onClose={close} applicationId={hire.applicationId} task={dialog.task} staff={view.staff} startDate={startDate} hireName={hire.name} /> : null}
      {dialog?.kind === "skip" ? (
        <ReasonDialog
          open
          onClose={close}
          title={`Skip “${dialog.task.title}”`}
          label="Reason"
          hint="Required. The task stays on the list as Skipped, with your reason."
          verb="Skip task"
          done="Task skipped"
          testId="onboarding-skip-dialog"
          field="reason"
          submit={(text) => skipOnboardingTaskAction(dialog.task.id, { reason: text })}
        />
      ) : null}
      {dialog?.kind === "give" ? <GiveDialog taskId={dialog.task.id} title={`Mark “${dialog.task.title}” done`} onClose={close} /> : null}
      {dialog?.kind === "paper" ? (
        <ReasonDialog
          open
          onClose={close}
          title={`Mark “${dialog.task.title}” done for ${first}`}
          label="Why are you marking it done for them?"
          hint="Required, for example: done on paper. Saved with the task."
          verb="Mark done"
          done="Task done"
          testId="onboarding-paper-dialog"
          field="note"
          submit={(text) => completeOnboardingTaskAction(dialog.task.id, { note: text })}
        />
      ) : null}
      {dialog?.kind === "cancel" ? (
        <ReasonDialog
          open
          onClose={close}
          title="Cancel onboarding"
          label="Reason"
          hint={`Required. This can't be undone. The tasks are kept. ${first}'s welcome link stops working and no more reminders go out.`}
          verb="Cancel onboarding"
          done="Onboarding cancelled"
          testId="onboarding-cancel-dialog"
          field="reason"
          submit={(text) => cancelOnboardingAction(hire.applicationId, { reason: text })}
        />
      ) : null}
      {dialog?.kind === "date" ? <ChangeStartDateDialog open onClose={close} applicationId={hire.applicationId} current={startDate} /> : null}
      {dialog?.kind === "welcome" ? <SendDialog open onClose={close} applicationId={hire.applicationId} firstName={first} again={false} warning={pageWarning(view, first)} /> : null}
      {dialog?.kind === "note" && hire.email ? <SendMessageDialog open onClose={close} applicationId={hire.applicationId} templates={templates} email={hire.email} /> : null}
    </>
  );
}
