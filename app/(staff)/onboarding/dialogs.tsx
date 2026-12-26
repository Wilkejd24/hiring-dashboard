"use client";

import { useState, useTransition } from "react";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { ASSIGNEE_LABELS, HIRE_TASK_KIND_LABELS, assigneeKinds, hireTaskKinds } from "@/data/hiring/onboarding-labels";
import { addOnboardingTaskAction, editOnboardingTaskAction, startOnboardingAction, type ChecklistTaskForm } from "../roles/onboarding-actions";
import type { FormState } from "../../../data/access/hiring-action-guard";
import { TaskFileField } from "../roles/[roleId]/applications/[applicationId]/task-file-field";
import { StaffNote } from "@/components/onboarding/staff-note";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";

/** The onboarding dialogs (stories 8.4): start, add or edit a task, and a required reason or note. */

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
export function StartDialog({ open, onClose, applicationId, templates, firstName, hireName }: { hireName: string; open: boolean; onClose: () => void; applicationId: string; templates: { id: string; name: string; staffOwners: string[] }[]; firstName: string }) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const { error, pending, run, fields } = useSubmit("Onboarding started", onClose);
  useUnsavedGuard(useChanged(templateId) && !pending, "Discard the template you chose?");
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
            {templates.find((t) => t.id === templateId)?.staffOwners.map((name) => <StaffNote key={name} name={name} hire={hireName} />)}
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
export function TaskDialog({
  open,
  onClose,
  applicationId,
  task,
  staff,
  startDate,
  hireName,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  task: TaskView | null;
  staff: { id: string; name: string; isStaff: boolean }[];
  startDate: string;
  hireName: string;
}) {
  const [form, setForm] = useState<ChecklistTaskForm>(
    task
      ? { title: task.title, details: task.details ?? "", assigneeKind: task.assigneeKind, assigneeUserId: task.assigneeUserId ?? "", hireTaskKind: task.hireTaskKind ?? "", dueDate: task.dueDate }
      : { ...EMPTY, dueDate: startDate },
  );
  const set = (patch: Partial<ChecklistTaskForm>) => setForm((f) => ({ ...f, ...patch }));
  const { error, pending, run, fields } = useSubmit(task ? "Task saved" : "Task added", onClose);
  const [uploading, setUploading] = useState(false);
  useUnsavedGuard(useChanged(form) && !pending, task ? "Discard your changes to this task?" : "Discard this unsaved task?");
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
                  {u.isStaff ? " · sees only their tasks" : ""}
                </option>
              ))}
            </select>
            <FieldError id="task-assigneeUserId-error" message={fields.assigneeUserId} />
            <StaffNote name={staff.find((u) => u.id === form.assigneeUserId && u.isStaff)?.name} hire={hireName} />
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
export function ReasonDialog({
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
  useUnsavedGuard(text.trim() !== "" && !pending, "Discard your unsaved note?");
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
