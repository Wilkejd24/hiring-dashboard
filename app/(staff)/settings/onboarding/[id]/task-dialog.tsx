"use client";

// The Add task and Edit task dialog of the template editor (story 8.3).

import { useRef, useState, useTransition } from "react";
import { acceptsByName } from "@/data/core/document-types";
import { ASSIGNEE_LABELS, HIRE_TASK_KIND_LABELS, hireTaskKinds, templateAssigneeKinds, type HireTaskKind, type TemplateAssigneeKind } from "@/data/hiring/onboarding-labels";
import { FIT_LABELS, fitFlags, type Fit } from "@/data/hiring/onboarding-fits";
import { DUE_DAY_MAX, DUE_DAY_MIN, HIRE_TASK_KIND_HINTS, TASK_DETAILS_MAX, TASK_TITLE_MAX, templateTaskFieldErrors } from "@/data/hiring/onboarding-template-model";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { StaffNote } from "@/components/onboarding/staff-note";
import { CONNECTION } from "@/components/forms/connection-error";
import { addTaskAction, discardCompanyFileAction, updateTaskAction } from "../actions";
import { CompanyFileField, type UploadState } from "./company-file-field";
import { uploadCompanyFile } from "@/components/onboarding/company-file-upload";

export type TaskFormValues = {
  title: string;
  details: string;
  assigneeKind: TemplateAssigneeKind;
  assigneeUserId: string;
  /** The due day as typed. */
  dueDay: string;
  onlyIfMinors: boolean;
  onlyFor: Fit[];
  hireTaskKind: HireTaskKind | "";
  file: { id: string; fileName: string; byteSize: number } | null;
};

const EMPTY: TaskFormValues = {
  title: "",
  details: "",
  assigneeKind: "hiring_manager",
  assigneeUserId: "",
  dueDay: "0",
  onlyIfMinors: false,
  onlyFor: [],
  hireTaskKind: "",
  file: null,
};

export type Users = { id: string; name: string; isStaff: boolean }[];

type Errors = Partial<Record<string, string>>;

/** E08-REQ-16, 17, 18: the task dialog, for Add task and Edit. */
export function TaskDialog({ users, templateId, taskId, values, templateUpdatedAt: openedAt, onClose }: { users: Users; templateId?: string; taskId?: string; values?: TaskFormValues; templateUpdatedAt?: string; onClose: () => void }) {
  const start = values ?? EMPTY;
  // The template's timestamp as of when this dialog opened (the form's values are frozen then too).
  const [templateUpdatedAt] = useState(openedAt);
  const [form, setForm] = useState<TaskFormValues>(start);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadState>({ status: "idle" });
  const [saving, startSaving] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  // Files uploaded in this dialog: any not attached when it closes is let go (the server keeps one a task uses).
  const uploaded = useRef<string[]>([]);
  const discardUnused = (keep: string | null) => {
    for (const id of uploaded.current) if (id !== keep) void discardCompanyFileAction(id).catch(() => undefined);
    uploaded.current = [];
  };
  const busy = saving || upload.status === "uploading";
  const mayClose = useUnsavedGuard(useChanged(form) && !saving, "Discard your changes to this task?");

  const set = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // An edited field's old message goes away; it comes back on the next save if it still applies.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  function close() {
    if (busy) return;
    discardUnused(start.file?.id ?? null);
    onClose();
  }

  const payload = () => ({
    title: form.title,
    details: form.details,
    assigneeKind: form.assigneeKind,
    assigneeUserId: form.assigneeUserId || null,
    dueDay: form.dueDay,
    onlyIfMinors: form.onlyIfMinors,
    onlyFor: form.onlyFor,
    hireTaskKind: form.hireTaskKind || null,
    companyFileId: form.file?.id ?? null,
  });

  function save() {
    setError(null);
    // The same schema the server uses: field errors show before anything is sent.
    const local = templateTaskFieldErrors(payload());
    if (local) {
      setErrors(local);
      return;
    }
    setErrors({});
    startSaving(async () => {
      try {
        const result = taskId ? await updateTaskAction(taskId, payload(), templateUpdatedAt ?? "") : await addTaskAction(templateId!, payload());
        if (result.ok) {
          discardUnused(form.file?.id ?? null);
          onClose();
          announceSaved(taskId ? "Task saved" : "Task added");
          return;
        }
        const f = result.error.fields ?? {};
        setErrors(f);
        // A field with no input of its own (the attached file) is shown in the box.
        setError(Object.keys(f).some((k) => k !== "companyFileId") ? null : (f.companyFileId ?? result.error.message));
      } catch {
        setError(CONNECTION);
      }
    });
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    // The browser's pre-check: name, type and size, so a 30 MB file is refused without uploading (E08-REQ-18).
    const check = acceptsByName(file.name, file.size);
    if (!check.ok) {
      setUpload({ status: "error", message: check.message });
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setUpload({ status: "uploading", name: check.fileName });
    try {
      const result = await uploadCompanyFile(file);
      if (result.ok) {
        uploaded.current.push(result.data.id);
        set("file", { id: result.data.id, fileName: result.data.fileName, byteSize: result.data.byteSize });
        setUpload({ status: "idle" });
      } else {
        setUpload({ status: "error", message: result.error.fields?.file ?? result.error.message });
      }
    } catch {
      setUpload({ status: "error", message: CONNECTION });
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  const describe = (key: string) => (errors[key] ? { "aria-invalid": true as const, "aria-describedby": `task-${key}-error` } : {});
  const isNewHire = form.assigneeKind === "new_hire";

  return (
    <Dialog open onClose={close} title={taskId ? "Edit task" : "Add task"} testId="task-dialog" wide>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) save();
        }}
      >
        <div>
          <label htmlFor="task-title" className="eyebrow block">
            Title
          </label>
          <input id="task-title" className={inputClass} value={form.title} maxLength={TASK_TITLE_MAX} disabled={busy} onChange={(e) => set("title", e.target.value)} {...describe("title")} />
          <FieldError id="task-title-error" message={errors.title} />
        </div>
        <div>
          <label htmlFor="task-details" className="eyebrow block">
            Details (optional)
          </label>
          <textarea id="task-details" rows={4} className={inputClass} value={form.details} maxLength={TASK_DETAILS_MAX} disabled={busy} onChange={(e) => set("details", e.target.value)} {...describe("details")} />
          <FieldError id="task-details-error" message={errors.details} />
        </div>

        <fieldset aria-describedby={errors.assigneeKind ? "task-assigneeKind-error" : undefined}>
          <legend className="eyebrow">Who does it</legend>
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 text-base">
            {templateAssigneeKinds.map((k) => (
              <label key={k} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="task-assignee"
                  value={k}
                  checked={form.assigneeKind === k}
                  disabled={busy}
                  onChange={() => set("assigneeKind", k)}
                />
                {ASSIGNEE_LABELS[k]}
              </label>
            ))}
          </div>
          <FieldError id="task-assigneeKind-error" message={errors.assigneeKind} />
        </fieldset>

        {form.assigneeKind === "user" ? (
          <div>
            <label htmlFor="task-user" className="eyebrow block">
              Staff member
            </label>
            <select id="task-user" className={inputClass} value={form.assigneeUserId} disabled={busy} onChange={(e) => set("assigneeUserId", e.target.value)} {...describe("assigneeUserId")}>
              <option value="">Choose a staff member</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                  {u.isStaff ? " · sees only their tasks" : ""}
                </option>
              ))}
              {form.assigneeUserId && !users.some((u) => u.id === form.assigneeUserId) ? <option value={form.assigneeUserId}>A staff member who is no longer active</option> : null}
            </select>
            <FieldError id="task-assigneeUserId-error" message={errors.assigneeUserId} />
            <StaffNote name={users.find((u) => u.id === form.assigneeUserId && u.isStaff)?.name} />
          </div>
        ) : null}

        {isNewHire ? (
          <fieldset aria-describedby={errors.hireTaskKind ? "task-hireTaskKind-error" : undefined}>
            <legend className="eyebrow">What the new hire does</legend>
            <div className="mt-1 flex flex-col gap-2 text-base">
              {hireTaskKinds.map((k) => (
                <label key={k} className="flex items-start gap-2">
                  <input className="mt-1.5" type="radio" name="task-kind" value={k} checked={form.hireTaskKind === k} disabled={busy} onChange={() => set("hireTaskKind", k)} />
                  <span>
                    {HIRE_TASK_KIND_LABELS[k]}
                    <span className="block text-sm text-text-muted">{HIRE_TASK_KIND_HINTS[k]}</span>
                  </span>
                </label>
              ))}
            </div>
            <FieldError id="task-hireTaskKind-error" message={errors.hireTaskKind} />
          </fieldset>
        ) : null}

        {isNewHire && form.hireTaskKind === "acknowledge" ? (
          <CompanyFileField file={form.file} upload={upload} busy={busy} inputRef={fileInput} onChoose={chooseFile} onRemove={() => set("file", null)} />
        ) : null}

        <div>
          <label htmlFor="task-due-day" className="eyebrow block">
            Due day, from the start date
          </label>
          <input
            id="task-due-day"
            className={`${inputClass} max-w-[10rem] tabular-nums`}
            type="number"
            inputMode="numeric"
            step={1}
            min={DUE_DAY_MIN}
            max={DUE_DAY_MAX}
            value={form.dueDay}
            disabled={busy}
            onChange={(e) => set("dueDay", e.target.value)}
            {...describe("dueDay")}
          />
          <p className="mt-1 text-sm text-text-muted">
            A whole number from {DUE_DAY_MIN} to {DUE_DAY_MAX}. −14 is two weeks before, 0 is the start date, 30 is a month after.
          </p>
          <FieldError id="task-dueDay-error" message={errors.dueDay} />
        </div>

        <fieldset>
          <legend className="eyebrow">Only some roles or people (optional)</legend>
          <div className="mt-1 flex flex-col gap-2 text-base">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.onlyIfMinors} disabled={busy} onChange={(e) => set("onlyIfMinors", e.target.checked)} />
              Only if the role works with minors
            </label>
            {fitFlags.map((flag) => (
              <label key={flag} className="flex items-center gap-2">
                <input type="checkbox" checked={form.onlyFor.includes(flag)} disabled={busy} onChange={(e) => set("onlyFor", e.target.checked ? [...form.onlyFor, flag] : form.onlyFor.filter((f) => f !== flag))} />
                Only for: {FIT_LABELS[flag]}
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-text-muted">With several ticked, all of them must be true.</p>
        </fieldset>

        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={busy} onClick={() => mayClose() && close()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={busy}>
            {saving ? "Saving…" : taskId ? "Save task" : "Add task"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
