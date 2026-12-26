"use client";

// The template editor's Add task and Edit buttons, which open the task dialog.

import { useRef, useState } from "react";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import { TaskDialog, type TaskFormValues, type Users } from "./task-dialog";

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
