"use client";

// Saves quick stage changes one at a time and words the confirmation, with its undo.

import { useState, useTransition } from "react";
import type { StageChange } from "@/data/hiring/stage-changes";
import { changeStageAction } from "../stage-actions";

/**
 * Story 17.4: quick stage changes where the work is: the board's column menus
 * and "+ Add stage", and "Edit stages" in the role's ⋯ menu. Each change saves
 * at once; the server applies it to the newest stages and checks `role.manage`.
 */

export type StageList = {
  roleId: string;
  stages: { id: string; name: string }[];
  /** Open applications by stage id, archived ones included. */
  open: Record<string, number>;
  /** Of those, the archived ones. */
  archived: Record<string, number>;
};

type Done = Extract<Awaited<ReturnType<typeof changeStageAction>>, { ok: true }>["data"];
export type Notice = { text: string; undo?: StageChange };

const UNREACHABLE = "Couldn't reach the dashboard. Reload to see whether it saved.";

export function useStageChanges(roleId: string) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** `say` words the confirmation, with the change that would take it back where that is safe. */
  function run(change: StageChange, say: (done: Done) => Notice | null, after?: () => void) {
    setError(null);
    setNotice(null);
    start(async () => {
      try {
        const result = await changeStageAction(roleId, change);
        if (!result.ok) return setError(result.error.message);
        setNotice(result.data.changed ? say(result.data) : null);
        after?.();
      } catch {
        setError(UNREACHABLE);
      }
    });
  }

  return {
    pending,
    notice,
    error,
    run,
    clear: () => (setNotice(null), setError(null)),
    add: (name: string, afterStageId: string | null | undefined, after?: () => void) =>
      run(
        { kind: "add", name, afterStageId },
        (done) => ({ text: `Added “${done.stage!.name}”.`, undo: { kind: "remove", stageId: done.stage!.id, expected: 0 } }),
        after,
      ),
    rename: (stage: { id: string; name: string }, name: string, after?: () => void) =>
      run(
        { kind: "rename", stageId: stage.id, from: stage.name, name },
        () => ({ text: `Renamed to “${name.trim()}”.`, undo: { kind: "rename", stageId: stage.id, from: name.trim(), name: stage.name } }),
        after,
      ),
    move: (stage: { id: string; name: string }, by: -1 | 1, after?: () => void) =>
      run({ kind: "move", stageId: stage.id, by }, () => ({ text: `Moved “${stage.name}”.`, undo: { kind: "move", stageId: stage.id, by: by === 1 ? -1 : 1 } }), after),
    remove: (stage: { id: string; name: string }, count: number, to: { id: string; name: string } | null, after?: () => void) =>
      run(
        { kind: "remove", stageId: stage.id, toStageId: to?.id, expected: count },
        (done) =>
          done.movedCount > 0
            ? { text: `Moved ${done.movedCount === 1 ? "1 person" : `${done.movedCount} people`} to ${to!.name} and removed “${stage.name}”.` }
            : { text: `Removed “${stage.name}”.`, undo: { kind: "restore", stage: done.stage!, index: done.index } },
        after,
      ),
    undo: () => notice?.undo && run(notice.undo, () => ({ text: "Undone." })),
  };
}

export type StageChanges = ReturnType<typeof useStageChanges>;
