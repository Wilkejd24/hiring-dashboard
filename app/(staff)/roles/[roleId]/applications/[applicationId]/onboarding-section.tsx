"use client";

import { Card } from "@/app/ui/card";
import { Chip } from "@/app/ui/chip";
import { useState, useTransition } from "react";
import type { OnboardingView, TaskView } from "@/src/hiring/onboarding";
import { readinessText, TASK_STATE_LABELS } from "@/src/hiring/onboarding-model";
import { ASSIGNEE_LABELS, HIRE_TASK_KIND_LABELS, assigneeKinds, hireTaskKinds } from "@/src/hiring/onboarding-labels";
import { formatChurchDate, formatDay } from "../../../../format";
import {
  addOnboardingTaskAction,
  cancelOnboardingAction,
  completeOnboardingTaskAction,
  editOnboardingTaskAction,
  skipOnboardingTaskAction,
  startOnboardingAction,
  type ChecklistTaskForm,
  type FormState,
} from "../../../actions";
import { TaskFileField } from "./task-file-field";
import { WelcomeEditor } from "./welcome-editor";
import {
  announceSaved,
  Dialog,
  ErrorBox,
  FieldError,
  inputClass,
  primaryButton,
  secondaryButton,
  textButton,
} from "../../../ui";

type Errors = { message: string; fields: Record<string, string> } | null;

/** Runs one action, keeps the dialog's text on a failure, and closes on success. */
function useSubmit(done: string, onClose: () => void) {
  const [error, setError] = useState<Errors>(null);
  const [pending, start] = useTransition();
  const run = (call: () => Promise<FormState>) => {
    setError(null);
    start(async () => {
      let result: FormState;
      try {
        result = await call();
      } catch {
        setError({ message: "Couldn't save. Check your connection and try again.", fields: {} });
        return;
      }
      if (result?.ok) {
        announceSaved(done);
        onClose();
      } else if (result) setError({ message: result.error.message, fields: result.error.fields ?? {} });
    });
  };
  return { error, pending, run, fields: error?.fields ?? {} };
}

function FormError({ error }: { error: Errors }) {
  return error && Object.keys(error.fields).length === 0 ? (
    <div className="mt-3">
      <ErrorBox>{error.message}</ErrorBox>
    </div>
  ) : null;
}

function Actions({ onClose, pending, verb, disabled = false }: { onClose: () => void; pending: boolean; verb: string; disabled?: boolean }) {
  return (
    <div className="mt-4 flex justify-end gap-2">
      <button type="button" className={textButton} disabled={pending} onClick={onClose}>
        Cancel
      </button>
      <button type="submit" className={primaryButton} disabled={pending || disabled}>
        {pending ? `${verb}…` : verb}
      </button>
    </div>
  );
}

/** E08-REQ-22, 23: pick a template; tasks that don't fit the role are left out. */
function StartDialog({ open, onClose, applicationId, templates, firstName }: { open: boolean; onClose: () => void; applicationId: string; templates: { id: string; name: string }[]; firstName: string }) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const { error, pending, run, fields } = useSubmit("Onboarding started", onClose);
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title="Start onboarding" testId="onboarding-start-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (templateId) run(() => startOnboardingAction(applicationId, { templateId }));
        }}
      >
        {templates.length === 0 ? (
          <p className="text-base">No template is available. Add one in Settings → Onboarding first.</p>
        ) : (
          <>
            <label htmlFor="onboarding-template" className="mb-1 block text-sm font-semibold">
              Template
            </label>
            <select id="onboarding-template" className={inputClass} value={templateId} disabled={pending} onChange={(e) => setTemplateId(e.target.value)} aria-invalid={fields.templateId ? true : undefined}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <FieldError id="onboarding-template-error" message={fields.templateId} />
            <p className="mt-2 text-sm text-text-muted">
              Copies the template&apos;s tasks onto {firstName}&apos;s checklist, each due on the start date plus its days. Tasks that don&apos;t apply to this role are left out, and a role that works with minors always gets a background check task. Changing the
              template later doesn&apos;t change this checklist.
            </p>
          </>
        )}
        <FormError error={error} />
        <Actions onClose={onClose} pending={pending} verb="Start onboarding" disabled={templates.length === 0} />
      </form>
    </Dialog>
  );
}

const EMPTY: ChecklistTaskForm = { title: "", details: "", assigneeKind: "hiring_manager", assigneeUserId: "", hireTaskKind: "", dueDate: "" };

/** E08-REQ-25: add or edit one task on this person's checklist. */
function TaskDialog({
  open,
  onClose,
  applicationId,
  task,
  staff,
  startDate,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  task: TaskView | null;
  staff: { id: string; name: string }[];
  startDate: string;
}) {
  const [form, setForm] = useState<ChecklistTaskForm>(
    task
      ? { title: task.title, details: task.details ?? "", assigneeKind: task.assigneeKind, assigneeUserId: task.assigneeUserId ?? "", hireTaskKind: task.hireTaskKind ?? "", dueDate: task.dueDate }
      : { ...EMPTY, dueDate: startDate },
  );
  const set = (patch: Partial<ChecklistTaskForm>) => setForm((f) => ({ ...f, ...patch }));
  const { error, pending, run, fields } = useSubmit(task ? "Task saved" : "Task added", onClose);
  const [uploading, setUploading] = useState(false);
  const fieldProps = (name: string, hint?: string) => ({
    "aria-invalid": fields[name] ? true : undefined,
    "aria-describedby": fields[name] ? `task-${name}-error` : hint,
  });
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title={task ? "Edit task" : "Add a task"} testId="onboarding-task-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run(() => (task ? editOnboardingTaskAction(task.id, form) : addOnboardingTaskAction(applicationId, form)));
        }}
      >
        <p className="mb-2 text-sm text-text-muted">Changes only this person&apos;s checklist, not the template.</p>
        <label htmlFor="task-title" className="mb-1 block text-sm font-semibold">
          Title
        </label>
        <input id="task-title" className={inputClass} value={form.title} maxLength={120} disabled={pending} onChange={(e) => set({ title: e.target.value })} {...fieldProps("title")} />
        <FieldError id="task-title-error" message={fields.title} />
        <label htmlFor="task-details" className="mt-3 mb-1 block text-sm font-semibold">
          Details <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <textarea id="task-details" rows={3} className={inputClass} value={form.details} disabled={pending} onChange={(e) => set({ details: e.target.value })} {...fieldProps("details")} />
        <FieldError id="task-details-error" message={fields.details} />
        <label htmlFor="task-assignee" className="mt-3 mb-1 block text-sm font-semibold">
          Who does it
        </label>
        <select id="task-assignee" className={inputClass} value={form.assigneeKind} disabled={pending} onChange={(e) => set({ assigneeKind: e.target.value })}>
          {assigneeKinds.map((k) => (
            <option key={k} value={k}>
              {ASSIGNEE_LABELS[k]}
            </option>
          ))}
        </select>
        {form.assigneeKind === "user" ? (
          <>
            <label htmlFor="task-staff" className="mt-3 mb-1 block text-sm font-semibold">
              Staff member
            </label>
            <select id="task-staff" className={inputClass} value={form.assigneeUserId} disabled={pending} onChange={(e) => set({ assigneeUserId: e.target.value })} {...fieldProps("assigneeUserId")}>
              <option value="">Choose…</option>
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <FieldError id="task-assigneeUserId-error" message={fields.assigneeUserId} />
          </>
        ) : null}
        {form.assigneeKind === "new_hire" ? (
          <>
            <label htmlFor="task-kind" className="mt-3 mb-1 block text-sm font-semibold">
              What the new hire does
            </label>
            <select id="task-kind" className={inputClass} value={form.hireTaskKind} disabled={pending} onChange={(e) => set({ hireTaskKind: e.target.value })} {...fieldProps("hireTaskKind")}>
              <option value="">Choose…</option>
              {hireTaskKinds.map((k) => (
                <option key={k} value={k}>
                  {HIRE_TASK_KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <FieldError id="task-hireTaskKind-error" message={fields.hireTaskKind} />
          </>
        ) : null}
        <TaskFileField
          shown={form.assigneeKind === "new_hire" && form.hireTaskKind === "acknowledge"}
          current={task?.file ?? null}
          disabled={pending || uploading}
          error={fields.companyFileId}
          onChange={(companyFileId) => set({ companyFileId })}
          onBusy={setUploading}
        />
        <label htmlFor="task-due" className="mt-3 mb-1 block text-sm font-semibold">
          Due date
        </label>
        <input id="task-due" type="date" className={`${inputClass} min-h-11 sm:w-56`} value={form.dueDate} disabled={pending} onChange={(e) => set({ dueDate: e.target.value })} {...fieldProps("dueDate")} />
        <FieldError id="task-dueDate-error" message={fields.dueDate} />
        <FormError error={error} />
        <Actions onClose={onClose} pending={pending} verb="Save" disabled={uploading || form.title.trim() === "" || form.dueDate === ""} />
      </form>
    </Dialog>
  );
}

/** A reason (skip, cancel) or a note ("done on paper"): one required text box. */
function ReasonDialog({
  open,
  onClose,
  title,
  label,
  hint,
  verb,
  done,
  testId,
  field,
  submit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  label: string;
  hint: string;
  verb: string;
  done: string;
  testId: string;
  field: string;
  submit: (text: string) => Promise<FormState>;
}) {
  const [text, setText] = useState("");
  const { error, pending, run, fields } = useSubmit(done, onClose);
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title={title} testId={testId}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) run(() => submit(text));
        }}
      >
        <label htmlFor={`${testId}-text`} className="mb-1 block text-sm font-semibold">
          {label}
        </label>
        <textarea id={`${testId}-text`} rows={3} className={inputClass} value={text} disabled={pending} onChange={(e) => setText(e.target.value)} aria-invalid={fields[field] ? true : undefined} aria-describedby={`${testId}-hint`} />
        <p id={`${testId}-hint`} className="mt-1 text-sm text-text-muted">
          {hint}
        </p>
        <FieldError id={`${testId}-error`} message={fields[field]} />
        <FormError error={error} />
        <Actions onClose={onClose} pending={pending} verb={verb} disabled={text.trim() === ""} />
      </form>
    </Dialog>
  );
}

type Dialogs = { kind: "start" } | { kind: "add" } | { kind: "edit"; task: TaskView } | { kind: "skip"; task: TaskView } | { kind: "paper"; task: TaskView } | { kind: "cancel" } | null;

/**
 * Story 8.4 (E08-REQ-25..31): the Hired profile's Onboarding section. Tasks by due date with assignee, state and overdue
 * marking, "N of M done · Ready / Not ready", and (for a user with `onboarding.manage`) Start onboarding, add, edit,
 * skip and cancel. A staff task can be ticked by its assignee. Interviewers read it only.
 */
export function OnboardingSection({
  view,
  applicationId,
  firstName,
  userId,
  canManage,
  readOnly,
}: {
  view: OnboardingView;
  applicationId: string;
  firstName: string;
  userId: string;
  canManage: boolean;
  /** An archived application offers no actions (E08-REQ-55). */
  readOnly: boolean;
}) {
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [pendingTask, setPendingTask] = useState<string | null>(null);
  const [tickError, setTickError] = useState<string | null>(null);
  const [, startTick] = useTransition();
  // The native dialog gives focus back to the button that opened it when it closes.
  const close = () => setDialog(null);
  const open = (d: Dialogs) => () => setDialog(d);
  const manage = canManage && !readOnly;
  const active = view.status === "active";

  function tick(task: TaskView) {
    setTickError(null);
    setPendingTask(task.id);
    startTick(async () => {
      try {
        const result = await completeOnboardingTaskAction(task.id, {});
        if (result?.ok) announceSaved("Task done");
        if (result?.ok) setTickError(null);
        else if (result) setTickError(result.error.message);
      } catch {
        setTickError("Couldn't save. Check your connection and try again.");
      } finally {
        setPendingTask(null);
      }
    });
  }

  const canTick = (t: TaskView) => active && !readOnly && t.state === "open" && (manage || (t.assigneeKind === "user" && t.assigneeUserId === userId));

  return (
    <Card
      title="Onboarding"
      data-testid="onboarding-section"
      actions={
        view.status !== "not_started" ? (
          <Chip variant={view.readiness.ready && active ? "success" : "neutral"} data-testid="onboarding-readout">
            {readinessText(view.readiness)}
          </Chip>
        ) : null
      }
    >
      <p className="mt-1 text-sm text-text-muted" data-testid="onboarding-start">
        Starts {formatChurchDate(view.startDate)}
        {view.templateName ? ` · from ${view.templateName}` : ""}
      </p>

      {view.status === "not_started" ? (
        <div className="mt-3">
          <p className="text-base">Onboarding hasn&apos;t been started for {firstName}.</p>
          {manage ? (
            <button type="button" className={`${primaryButton} mt-3 min-h-11`} onClick={open({ kind: "start" })} data-testid="onboarding-start-button">
              Start onboarding…
            </button>
          ) : null}
        </div>
      ) : null}

      {view.status === "cancelled" && view.cancel ? (
        <p className="mt-3 rounded-md border border-l-4 border-clay border-l-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2 text-sm" data-testid="onboarding-cancelled">
          <b>Cancelled</b> {formatDay(view.cancel.at)}
          {view.cancel.byName ? ` by ${view.cancel.byName}` : ""}. Reason: {view.cancel.reason}
        </p>
      ) : null}

      {view.status !== "not_started" ? (
        view.tasks.length === 0 ? (
          <p className="mt-3 text-base" data-testid="onboarding-empty">
            No tasks on this checklist.
          </p>
        ) : (
          <ul className="m-0 mt-3 list-none p-0" data-testid="onboarding-tasks">
            {view.tasks.map((t) => (
              <li key={t.id} className="border-b border-divider py-3 first:pt-0 last:border-b-0" data-testid="onboarding-task" data-state={t.state}>
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <p className={`m-0 text-base font-semibold ${t.state === "skipped" ? "text-text-muted line-through" : ""}`}>{t.title}</p>
                    <p className="m-0 text-sm text-text-muted">
                      Due {formatChurchDate(t.dueDate)} · {t.assigneeName}
                      {t.hireTaskKind ? ` · ${HIRE_TASK_KIND_LABELS[t.hireTaskKind]}` : ""}
                    </p>
                    {t.details ? <p className="m-0 mt-1 text-sm whitespace-pre-wrap">{t.details}</p> : null}
                  </div>
                  <span className="flex items-center gap-2 text-sm">
                    {t.overdue ? (
                      <b className="text-[#7d4033]" data-testid="onboarding-overdue">
                        Overdue
                      </b>
                    ) : null}
                    <span data-testid="onboarding-task-state" className="font-semibold">
                      {TASK_STATE_LABELS[t.state]}
                    </span>
                  </span>
                </div>
                {t.state === "done" ? (
                  <p className="m-0 mt-1 text-sm text-text-muted">
                    {t.doneByName ? `Marked done by ${t.doneByName}` : "Done by the new hire"}
                    {t.doneAt ? ` · ${formatDay(t.doneAt)}` : ""}
                    {t.doneNote ? ` · ${t.doneNote}` : ""}
                  </p>
                ) : null}
                {t.state === "skipped" ? (
                  <p className="m-0 mt-1 text-sm text-text-muted">
                    Skipped{t.skippedByName ? ` by ${t.skippedByName}` : ""}: {t.skipReason}
                  </p>
                ) : null}
                {t.state === "open" && active && !readOnly && (canTick(t) || manage) ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {canTick(t) ? (
                      <button
                        type="button"
                        className={`${secondaryButton} min-h-11`}
                        disabled={pendingTask === t.id}
                        onClick={() => {
                          if (t.assigneeKind === "new_hire") setDialog({ kind: "paper", task: t });
                          else tick(t);
                        }}
                        data-testid="onboarding-done"
                      >
                        {t.assigneeKind === "new_hire" ? "Mark done for them…" : pendingTask === t.id ? "Saving…" : "Mark done"}
                      </button>
                    ) : null}
                    {manage ? (
                      <>
                        <button type="button" className={`${secondaryButton} min-h-11`} onClick={open({ kind: "edit", task: t })} data-testid="onboarding-edit">
                          Edit
                        </button>
                        <button type="button" className={`${secondaryButton} min-h-11`} onClick={open({ kind: "skip", task: t })} data-testid="onboarding-skip">
                          Skip…
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )
      ) : null}
      {tickError ? (
        <div className="mt-3">
          <ErrorBox>{tickError}</ErrorBox>
        </div>
      ) : null}

      {active && manage ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={`${secondaryButton} min-h-11`} onClick={open({ kind: "add" })} data-testid="onboarding-add">
            Add task
          </button>
          <button type="button" className={`${textButton} min-h-11`} onClick={open({ kind: "cancel" })} data-testid="onboarding-cancel">
            Cancel onboarding…
          </button>
        </div>
      ) : null}

      {view.status !== "cancelled" && manage ? <WelcomeEditor view={view} applicationId={applicationId} firstName={firstName} readOnly={readOnly} /> : null}

      {dialog?.kind === "start" ? <StartDialog open onClose={close} applicationId={applicationId} templates={view.templates} firstName={firstName} /> : null}
      {dialog?.kind === "add" ? <TaskDialog open onClose={close} applicationId={applicationId} task={null} staff={view.staff} startDate={view.startDate} /> : null}
      {dialog?.kind === "edit" ? <TaskDialog open onClose={close} applicationId={applicationId} task={dialog.task} staff={view.staff} startDate={view.startDate} /> : null}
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
      {dialog?.kind === "paper" ? (
        <ReasonDialog
          open
          onClose={close}
          title={`Mark “${dialog.task.title}” done for ${firstName}`}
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
          hint={`Required. This can't be undone. The tasks are kept. ${firstName}'s welcome link stops working and no more reminders go out.`}
          verb="Cancel onboarding"
          done="Onboarding cancelled"
          testId="onboarding-cancel-dialog"
          field="reason"
          submit={(text) => cancelOnboardingAction(applicationId, { reason: text })}
        />
      ) : null}
    </Card>
  );
}
