"use client";

// Keeps a form's unsaved changes while they are typed, and brings them back with a note.

import { useEffect, useRef, useState } from "react";
import { formatDay, formatTime } from "@/components/formatting/format";
import { openKept, olderKept, setAside, writeKept, type KeptCopy } from "./kept-copies";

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
