"use client";

import { useState } from "react";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { ASSIGNEE_LABELS, HIRE_TASK_KIND_LABELS, assigneeKinds, hireTaskKinds } from "@/data/hiring/onboarding-labels";
import { addOnboardingTaskAction, editOnboardingTaskAction, type ChecklistTaskForm } from "../roles/onboarding-actions";
import type { FormState } from "../../../data/access/hiring-action-guard";
import { TaskFileField } from "./task-file-field";
import { Actions, FormError, useSubmit } from "./dialog-parts";
import { StaffNote } from "@/components/onboarding/staff-note";
import { Dialog } from "@/components/dialogs/dialog";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";

/** The onboarding dialogs for one task (story 8.4): add or edit it, and a required reason or note. */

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
