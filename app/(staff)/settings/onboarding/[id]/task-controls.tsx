"use client";

import { useRef, useState, useTransition } from "react";
import { acceptsByName, DOCUMENT_ACCEPT, DOCUMENT_HINT, formatFileSize } from "@/src/core/document-types";
import type { ActionResult } from "@/src/core/result";
import {
  ASSIGNEE_LABELS,
  assigneeKinds,
  DUE_DAY_MAX,
  DUE_DAY_MIN,
  HIRE_TASK_KIND_HINTS,
  HIRE_TASK_KIND_LABELS,
  hireTaskKinds,
  TASK_DETAILS_MAX,
  TASK_TITLE_MAX,
  templateTaskFieldErrors,
  type AssigneeKind,
  type HireTaskKind,
} from "@/src/hiring/onboarding-template-model";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../roles/ui";
import { addTaskAction, discardCompanyFileAction, moveTaskAction, removeTaskAction, updateTaskAction } from "../actions";

/** The template editor's controls (story 8.3, E08-REQ-16..19): the task dialog, Move up/down and Remove. */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const iconButton =
  "rounded-(--radius) border border-border bg-surface px-2.5 py-1.5 text-sm font-semibold text-text enabled:hover:border-border-strong enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40";

export type TaskFormValues = {
  title: string;
  details: string;
  assigneeKind: AssigneeKind;
  assigneeUserId: string;
  /** The due day as typed. */
  dueDay: string;
  onlyIfMinors: boolean;
  onlyIfMinisterial: boolean;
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
  onlyIfMinisterial: false,
  hireTaskKind: "",
  file: null,
};

type Users = { id: string; name: string }[];

function useOpener() {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  };
  return { button, open, show: () => setOpen(true), close };
}

export function AddTaskButton({ templateId, users }: { templateId: string; users: Users }) {
  const { button, open, show, close } = useOpener();
  return (
    <>
      <button ref={button} type="button" className={primaryButton} onClick={show}>
        + Add task
      </button>
      {open ? <TaskDialog users={users} templateId={templateId} onClose={close} /> : null}
    </>
  );
}

export function EditTaskButton({ taskId, users, values, templateUpdatedAt }: { taskId: string; users: Users; values: TaskFormValues; templateUpdatedAt: string }) {
  const { button, open, show, close } = useOpener();
  return (
    <>
      <button ref={button} type="button" className={secondaryButton} onClick={show} aria-label={`Edit task ${values.title}`}>
        Edit
      </button>
      {open ? <TaskDialog users={users} taskId={taskId} values={values} templateUpdatedAt={templateUpdatedAt} onClose={close} /> : null}
    </>
  );
}

/** E08-REQ-19: one place up or down among the tasks that share a due day. */
export function MoveTaskButtons({ taskId, title, canMoveUp, canMoveDown }: { taskId: string; title: string; canMoveUp: boolean; canMoveDown: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function move(direction: "up" | "down") {
    setError(null);
    startTransition(async () => {
      try {
        const result = await moveTaskAction(taskId, direction);
        if (!result.ok) return setError(result.error.message);
        announceSaved("Task moved");
        // The row re-renders in its new place: put focus back on the same button.
        requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`move-${direction}-${taskId}`)?.focus()));
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <button id={`move-up-${taskId}`} type="button" className={iconButton} disabled={pending || !canMoveUp} onClick={() => move("up")} aria-label={`Move ${title} up`} title={canMoveUp ? "Move up" : "First of its due day"}>
        ↑
      </button>
      <button id={`move-down-${taskId}`} type="button" className={iconButton} disabled={pending || !canMoveDown} onClick={() => move("down")} aria-label={`Move ${title} down`} title={canMoveDown ? "Move down" : "Last of its due day"}>
        ↓
      </button>
      {error ? (
        <div className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}

export function RemoveTaskButton({ taskId, title }: { taskId: string; title: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (!window.confirm(`Remove "${title}" from this template? Checklists already started keep it.`)) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await removeTaskAction(taskId);
        if (!result.ok) return setError(result.error.message);
        announceSaved("Task removed");
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <button type="button" className={secondaryButton} disabled={pending} onClick={remove} aria-label={`Remove task ${title}`}>
        {pending ? "Removing…" : "Remove"}
      </button>
      {error ? (
        <div className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}

type Errors = Partial<Record<string, string>>;

type UploadState = { status: "idle" } | { status: "uploading"; name: string } | { status: "error"; message: string };

/** POSTs one file to the template files route; the answer is the JSON `ActionResult`. */
async function uploadCompanyFile(file: File): Promise<ActionResult<{ id: string; fileName: string; byteSize: number }>> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch("/settings/onboarding/files", { method: "POST", body });
  return (await response.json()) as ActionResult<{ id: string; fileName: string; byteSize: number }>;
}

/** E08-REQ-16, 17, 18: the task dialog, for Add task and Edit. */
function TaskDialog({ users, templateId, taskId, values, templateUpdatedAt: openedAt, onClose }: { users: Users; templateId?: string; taskId?: string; values?: TaskFormValues; templateUpdatedAt?: string; onClose: () => void }) {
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
  const dirty = JSON.stringify(form) !== JSON.stringify(start);
  const busy = saving || upload.status === "uploading";

  const set = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    // An edited field's old message goes away; it comes back on the next save if it still applies.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  function close() {
    if (busy) return;
    if (dirty && !window.confirm("Discard your changes to this task?")) return;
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
    onlyIfMinisterial: form.onlyIfMinisterial,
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
            {assigneeKinds.map((k) => (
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
                </option>
              ))}
              {form.assigneeUserId && !users.some((u) => u.id === form.assigneeUserId) ? <option value={form.assigneeUserId}>A staff member who is no longer active</option> : null}
            </select>
            <FieldError id="task-assigneeUserId-error" message={errors.assigneeUserId} />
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
          <div data-testid="task-file">
            <p className="eyebrow">File to read</p>
            {form.file ? (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-base">
                <span className="break-all" data-testid="task-file-name">
                  <a href={`/settings/onboarding/files/${form.file.id}`} target="_blank" rel="noreferrer" className="underline">
                    {form.file.fileName}
                  </a>
                </span>
                <span className="text-sm tabular-nums text-text-muted">{formatFileSize(form.file.byteSize)}</span>
                <button type="button" className={textButton} disabled={busy} onClick={() => set("file", null)}>
                  Remove file
                </button>
              </p>
            ) : (
              <p className="mt-1 text-sm text-text-muted">No file attached yet. Attach it before you use this template.</p>
            )}
            <label htmlFor="task-file-input" className={`${secondaryButton} mt-2 inline-block cursor-pointer`}>
              {form.file ? "Replace file" : "Attach a file"}
            </label>
            <input
              id="task-file-input"
              ref={fileInput}
              type="file"
              accept={DOCUMENT_ACCEPT}
              className="sr-only"
              disabled={busy}
              onChange={(e) => void chooseFile(e.target.files?.[0])}
            />
            <p className="mt-1 text-sm text-text-muted">{DOCUMENT_HINT}</p>
            {upload.status === "uploading" ? (
              <p role="status" className="mt-1 text-sm">
                Uploading {upload.name}…
              </p>
            ) : null}
            {upload.status === "error" ? <FieldError id="task-file-error" message={upload.message} /> : null}
          </div>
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
          <legend className="eyebrow">Only some roles (optional)</legend>
          <div className="mt-1 flex flex-col gap-2 text-base">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.onlyIfMinors} disabled={busy} onChange={(e) => set("onlyIfMinors", e.target.checked)} />
              Only if the role works with minors
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.onlyIfMinisterial} disabled={busy} onChange={(e) => set("onlyIfMinisterial", e.target.checked)} />
              Only if the role is ministerial
            </label>
          </div>
        </fieldset>

        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={busy} onClick={close}>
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
