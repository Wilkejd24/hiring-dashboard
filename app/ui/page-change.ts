"use client";

import { useSyncExternalStore } from "react";

/**
 * Story 19.12: the one place where a change of page starts and ends. Every link reports here (app/ui/link.tsx), from
 * the press until the new page is on screen; the old page stays up meanwhile. Whatever wants to mark or animate a
 * change of page listens here.
 *
 * - `to`: the address asked for, from the press on; null when no change is under way.
 * - `waiting`: it has taken longer than `WAITING_AFTER_MS`, so it is worth saying so.
 */
export type PageChange = { to: string | null; waiting: boolean };

export const WAITING_AFTER_MS = 400;

const still: PageChange = { to: null, waiting: false };
let change = still;
let owner: object | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function publish(next: PageChange) {
  change = next;
  listeners.forEach((listener) => listener());
}

/** A link's page is on its way. A second press takes over from the first. */
export function pageChangeStarted(by: object, to: string) {
  owner = by;
  clearTimeout(timer);
  timer = setTimeout(() => publish({ to, waiting: true }), WAITING_AFTER_MS);
  publish({ to, waiting: false });
}

/** Arrived, given up, or gone with the old page. Only the latest press can end the change. */
export function pageChangeEnded(by: object) {
  if (owner !== by) return;
  owner = null;
  clearTimeout(timer);
  publish(still);
}

export function subscribePageChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const usePageChange = () => useSyncExternalStore(subscribePageChange, () => change, () => still);
