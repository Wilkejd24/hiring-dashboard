"use client";

// Move up and Move down for a task in the template editor.

import { useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { CONNECTION } from "../../../roles/[roleId]/applications/[applicationId]/connection-error";
import { moveTaskAction } from "../actions";

const iconButton =
  "rounded-(--radius) border border-border bg-surface px-2.5 py-1.5 text-sm font-semibold text-text enabled:hover:border-border-strong enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40";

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
