"use client";

// Remove for a task in the template editor.

import { useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { CONNECTION } from "../../../roles/[roleId]/applications/[applicationId]/connection-error";
import { removeTaskAction } from "../actions";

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
