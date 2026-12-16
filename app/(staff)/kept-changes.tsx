"use client";

import { useEffect, useRef, useState } from "react";
import { button } from "@/app/ui/styles";
import { saveFailure, type SaveFailureKind } from "./save-failure";

/**
 * Unsaved staff edits kept on this device, so a failed save (an app update, a
 * dropped connection, an expired session) never loses typed work. Keyed by the
 * thing and the step being edited (`role:<id>:online`), stored in
 * localStorage with when it was kept; older than 7 days is dropped. Only staff
 * setup text goes here, never applicant data. Every storage call is in
 * try/catch: with storage blocked the form still works, just without the copy.
 */

const PREFIX = "hd-staff-draft:";
export const KEPT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type Stored = { savedAt: number; value: unknown };

export function readKept<T>(key: string): T | undefined {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    if (!parsed || typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > KEPT_MAX_AGE_MS || parsed.value === undefined) {
      window.localStorage.removeItem(PREFIX + key);
      return undefined;
    }
    return parsed.value as T;
  } catch {
    return undefined;
  }
}

export function writeKept(key: string, value: unknown): void {
  try {
    if (value === undefined) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), value } satisfies Stored));
  } catch {
    // Storage unavailable or full: nothing kept.
  }
}

/**
 * Keeps `value` while `dirty`, removes it once clean (a successful save makes
 * the editor clean, so the copy goes with it). On first load a kept copy is
 * handed to `restore` and `restored` turns on, for the "Restored your unsaved
 * changes" note; `discard` drops the copy and hides the note (the caller
 * resets its fields to the saved values).
 */
export function useKeptChanges<T>({
  key,
  value,
  dirty,
  restore,
}: {
  key: string | null;
  value: T;
  dirty: boolean;
  /** Applies a kept copy; returns false when it is unusable (old shape) or the same as saved, so no note shows. */
  restore: (kept: T) => boolean;
}) {
  const [restored, setRestored] = useState(false);
  const loaded = useRef(false);
  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });

  useEffect(() => {
    if (!key) return;
    const kept = readKept<T>(key);
    loaded.current = true;
    if (kept === undefined) return;
    let used = false;
    try {
      used = restoreRef.current(kept);
    } catch {
      used = false;
    }
    if (!used) {
      writeKept(key, undefined);
      return;
    }
    // Storage is only readable after hydration, so the restore has to happen in an effect.
    setRestored(true);
  }, [key]);

  const json = dirty ? JSON.stringify(value) : null;
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    // Not before the first read (that render has no key's copy loaded yet).
    if (!key || !loaded.current) return;
    const before = previous.current;
    previous.current = json;
    writeKept(key, json === null ? undefined : (JSON.parse(json) as unknown));
    // Unsaved → clean (saved or discarded): the note goes. Not on the first pass, which runs before a restore lands.
    if (json === null && before != null) setRestored(false);
  }, [key, json]);

  return {
    restored,
    discard() {
      if (key) writeKept(key, undefined);
      setRestored(false);
    },
  };
}

/** The quiet line over a form whose unsaved changes came back from this device. */
export function RestoredNote({ onDiscard }: { onDiscard: () => void }) {
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-2 text-sm text-text-muted" role="status" data-testid="restored-note">
      Restored your unsaved changes.
      <button
        type="button"
        onClick={onDiscard}
        className="min-h-9 rounded-(--radius) px-1 font-semibold text-text underline underline-offset-4 hover:decoration-2 max-[759px]:min-h-11"
      >
        Discard
      </button>
    </p>
  );
}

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
