"use client";

import { useEffect, useRef, useState } from "react";
import { button } from "@/app/ui/styles";
import { formatDay, formatTime } from "./format";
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

/** `base` is the role's latest save when the typing began; copies kept before it was recorded have none. */
type Stored = { savedAt: number; base?: number; value: unknown };
export type KeptCopy<T = unknown> = { slot: string; savedAt: number; value: T };

const OLDER = "~older:";

function readStored(slot: string): Stored | undefined {
  try {
    const raw = window.localStorage.getItem(PREFIX + slot);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    if (!parsed || typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > KEPT_MAX_AGE_MS || parsed.value === undefined) {
      window.localStorage.removeItem(PREFIX + slot);
      return undefined;
    }
    return parsed as Stored;
  } catch {
    return undefined;
  }
}

export function readKept<T>(key: string): T | undefined {
  return readStored(key)?.value as T | undefined;
}

export function writeKept(key: string, value: unknown, base?: number): void {
  try {
    if (value === undefined) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), base, value } satisfies Stored));
  } catch {
    // Storage unavailable or full: nothing kept.
  }
}

/** Removes every kept copy whose key starts with `start` (a deleted role's). */
export function forgetKept(start: string): void {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith(PREFIX + start)) window.localStorage.removeItem(k);
  } catch {
    // Storage unavailable: nothing was kept.
  }
}

/** Writes a copy to its own slot beside `key`, where later typing can't overwrite it. False when storage refused. */
function setAside(key: string, copy: Stored): boolean {
  try {
    window.localStorage.setItem(`${PREFIX}${key}${OLDER}${copy.savedAt}`, JSON.stringify(copy));
    return true;
  } catch {
    return false;
  }
}

/**
 * The first read of `key` on a page showing the role as saved at `roleSavedAt`.
 * A copy begun from that save comes back as `current`, to restore. One begun
 * before a later save is moved aside, never dropped, and listed in `older`
 * (newest first) for the person to restore or discard. `held` means it could
 * not be moved, so `key` must not be written over.
 */
export function openKept<T>(key: string, roleSavedAt: number): { current?: T; older: KeptCopy<T>[]; held: boolean } {
  let current = readStored(key);
  let held = false;
  if (current && (current.base ?? current.savedAt) < roleSavedAt) {
    if (setAside(key, current)) writeKept(key, undefined);
    else held = true;
    current = undefined;
  }
  return { current: current?.value as T | undefined, older: olderKept<T>(key), held };
}

/** The copies set aside for `key`, newest first. */
export function olderKept<T>(key: string): KeptCopy<T>[] {
  try {
    const start = `${PREFIX}${key}${OLDER}`;
    const slots = Object.keys(window.localStorage)
      .filter((k) => k.startsWith(start))
      .map((k) => k.slice(PREFIX.length));
    return slots
      .flatMap((slot) => {
        const stored = readStored(slot);
        return stored ? [{ slot, savedAt: stored.savedAt, value: stored.value as T }] : [];
      })
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

/**
 * Keeps `value` while `dirty`, removes it once clean (a successful save makes
 * the editor clean, so the copy goes with it). On first load a copy begun from
 * the role's latest save is handed to `restore` and `restored` turns on, for
 * the "Restored your unsaved changes" note; `discard` drops the copy and hides
 * the note (the caller resets its fields to the saved values). A copy older
 * than the latest save is never applied by itself: the saved values stay and
 * `offer` holds it for `OlderCopyNote`.
 */
export function useKeptChanges<T>({
  key,
  roleSavedAt,
  value,
  dirty,
  restore,
}: {
  key: string | null;
  /** When the role was last saved (ms), as the page was rendered. */
  roleSavedAt: number;
  value: T;
  dirty: boolean;
  /**
   * Returns false when a kept copy is unusable (old shape) or the same as saved, so nothing shows.
   * With `apply`, also puts it in the fields.
   */
  restore: (kept: T, apply: boolean) => boolean;
}) {
  const [restored, setRestored] = useState(false);
  const [older, setOlder] = useState<KeptCopy<T>[]>([]);
  const loaded = useRef(false);
  const held = useRef(false);
  const base = useRef(roleSavedAt);
  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });

  /** `restore`, taking a copy that makes it throw as unusable. */
  function tryRestore(kept: T, apply: boolean): boolean {
    try {
      return restoreRef.current(kept, apply);
    } catch {
      return false;
    }
  }

  /** Drops the copies that would change nothing, and offers the rest. */
  function offerable(copies: KeptCopy<T>[]): KeptCopy<T>[] {
    return copies.filter((copy) => {
      if (tryRestore(copy.value, false)) return true;
      writeKept(copy.slot, undefined);
      return false;
    });
  }

  useEffect(() => {
    if (!key) return;
    const found = openKept<T>(key, roleSavedAt);
    loaded.current = true;
    held.current = found.held;
    // Storage is only readable after hydration, so this has to happen in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage, read once after hydration
    setOlder(offerable(found.older));
    if (found.current === undefined) return;
    if (!tryRestore(found.current, true)) {
      writeKept(key, undefined);
      return;
    }
    setRestored(true);
    // Once per key: a later save of the role must not re-read the copy this page is writing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const json = dirty ? JSON.stringify(value) : null;
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    // Not before the first read (that render has no key's copy loaded yet).
    if (!key || !loaded.current || held.current) return;
    const before = previous.current;
    previous.current = json;
    // The copy belongs to the save it began from, however long the typing goes on.
    if (before == null) base.current = roleSavedAt;
    writeKept(key, json === null ? undefined : (JSON.parse(json) as unknown), base.current);
    // Unsaved → clean (saved or discarded): the note goes. Not on the first pass, which runs before a restore lands.
    if (json === null && before != null) setRestored(false);
    // `roleSavedAt` is read only when typing begins: a later save must not re-date a copy already being kept.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, json]);

  const offer = older[0];
  return {
    restored,
    offer,
    discard() {
      if (key) writeKept(key, undefined);
      setRestored(false);
    },
    restoreOlder() {
      if (!key || !offer) return;
      // What is on screen and unsaved is set aside first, so it is offered next instead of being lost.
      if (json !== null && !setAside(key, { savedAt: Date.now(), value: JSON.parse(json) as unknown })) return;
      writeKept(offer.slot, undefined);
      // Chosen by the person: from here it is kept as typed on top of the latest save.
      base.current = roleSavedAt;
      tryRestore(offer.value, true);
      setOlder(offerable(olderKept<T>(key)));
    },
    discardOlder() {
      if (!key || !offer) return;
      writeKept(offer.slot, undefined);
      setOlder(offerable(olderKept<T>(key)));
    },
  };
}

const noteButton =
  "min-h-9 rounded-(--radius) px-1 font-semibold text-text underline underline-offset-4 hover:decoration-2 max-[759px]:min-h-11";

/** The line over a form when this device has unsaved changes older than the role's latest save. */
export function OlderCopyNote({ kept }: { kept: { offer?: { savedAt: number }; restoreOlder: () => void; discardOlder: () => void } }) {
  if (!kept.offer) return null;
  const at = new Date(kept.offer.savedAt);
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-2 text-sm text-text" role="status" data-testid="older-copy-note">
      You have unsaved changes from {formatDay(at)}, {formatTime(at)}.
      <button type="button" onClick={kept.restoreOlder} className={noteButton}>
        Restore
      </button>
      <button type="button" onClick={kept.discardOlder} className={noteButton}>
        Discard
      </button>
    </p>
  );
}

/** The quiet line over a form whose unsaved changes came back from this device. */
export function RestoredNote({ onDiscard }: { onDiscard: () => void }) {
  return (
    <p className="mb-3 flex flex-wrap items-center gap-x-2 text-sm text-text-muted" role="status" data-testid="restored-note">
      Restored your unsaved changes.
      <button
        type="button"
        onClick={onDiscard}
        className={noteButton}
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
