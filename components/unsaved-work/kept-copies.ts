// Where unsaved staff edits are kept on this device: writing, reading, setting aside and forgetting the copies.

/**
 * Unsaved staff edits kept on this device, so a failed save (an app update, a
 * dropped connection, an expired session) never loses typed work. Keyed by the
 * thing and the step being edited (`role:<id>:online`), stored in
 * localStorage with when it was kept; older than 7 days is dropped. Only staff
 * setup text goes here, never applicant data. Every storage call is in
 * try/catch: with storage blocked the form still works, just without the copy.
 */

export const PREFIX = "hd-staff-draft:";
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
export function setAside(key: string, copy: Stored): boolean {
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
