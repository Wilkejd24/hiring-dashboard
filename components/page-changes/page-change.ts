"use client";

import { useSyncExternalStore } from "react";

/**
 * Story 19.12: the one place where a change of page starts and ends. Every link reports here (components/controls/link.tsx), from
 * the press until the new page is on screen; the old page stays up meanwhile. Whatever wants to mark or animate a
 * change of page listens here.
 *
 * - `to`: the address asked for, from the press on; null when no change is under way.
 * - `waiting`: it has taken longer than `WAITING_AFTER_MS`, so it is worth saying so.
 * - `offline`: a press was held back because there is no connection; it clears when the connection is back.
 */
export type PageChange = { to: string | null; waiting: boolean; offline: boolean };

export const WAITING_AFTER_MS = 400;
/** No answer by now: nothing goes on looking as if the page were here. */
export const GIVE_UP_MS = 15_000;

const still: PageChange = { to: null, waiting: false, offline: false };
let change = still;
let owner: object | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let tired: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(change: PageChange) => void>();

function publish(next: PageChange) {
  change = next;
  listeners.forEach((listener) => listener(next));
}

/** A link's page is on its way. A second press takes over from the first. */
export function pageChangeStarted(by: object, to: string) {
  owner = by;
  clearTimeout(timer);
  clearTimeout(tired);
  timer = setTimeout(() => publish({ to, waiting: true, offline: false }), WAITING_AFTER_MS);
  // Still said to be waiting, but no longer on the way anywhere.
  tired = setTimeout(() => publish({ to: null, waiting: true, offline: false }), GIVE_UP_MS);
  publish({ to, waiting: false, offline: false });
}

/** Arrived, given up, or gone with the old page. Only the latest press can end the change. */
export function pageChangeEnded(by: object) {
  if (owner !== by) return;
  owner = null;
  clearTimeout(timer);
  clearTimeout(tired);
  publish(still);
}

/**
 * Without a connection Next would leave for the browser's own error page, losing the page on screen. The press is
 * held back instead and said so.
 */
export function pageChangeRefusedOffline() {
  publish({ ...still, offline: true });
  window.addEventListener("online", () => publish(still), { once: true });
}

export function subscribePageChange(listener: (change: PageChange) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const usePageChange = () => useSyncExternalStore(subscribePageChange, () => change, () => still);
