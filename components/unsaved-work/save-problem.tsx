"use client";

// What a form shows when a save fails, and the Reload that keeps what was typed.

import { button } from "@/components/controls/styles";
import { PREFIX } from "./kept-copies";
import { saveFailure, type SaveFailureKind } from "./save-failure";

let leaving = false;

/** Whether this device can keep a copy at all (private mode or a full quota cannot). */
function canKeep(): boolean {
  try {
    const probe = `${PREFIX}probe`;
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/** True once the person chose Reload: the unsaved-changes guards let the page go (the changes are kept). */
export function leavingOnPurpose(): boolean {
  return leaving;
}

/** What a failed save shows: the honest reason and, unless it was the connection, a Reload button. */
export type SaveProblem = { kind: SaveFailureKind; message: string };

export function saveProblem(error: unknown): SaveProblem {
  return saveFailure(error);
}

export function SaveProblemText({ problem }: { problem: SaveProblem }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="save-problem" data-kind={problem.kind}>
      <span>{problem.message}</span>
      {problem.kind === "network" ? null : (
        <button
          type="button"
          className={button({ variant: "secondary", size: "sm" })}
          onClick={() => {
            // Skip the "leave page?" question only when the copy really is kept; otherwise let the guard ask.
            if (canKeep()) {
              leaving = true;
              // A reload stopped before it unloads must not switch the guards off for later.
              window.setTimeout(() => {
                leaving = false;
              }, 5000);
            }
            window.location.reload();
          }}
        >
          Reload
        </button>
      )}
    </span>
  );
}
