"use client";

import { useSyncExternalStore, type ReactNode } from "react";

/**
 * Story 11 (E07-REQ-31): "Show all sections" in ⋯ More. A per-browser choice,
 * kept in localStorage; every profile in that browser then shows every Overview
 * section until it is turned off. A browser that blocks storage keeps the
 * choice only until the page is left.
 */
const KEY = "hd-show-all-sections";
const EVENT = "hiring:show-all-sections";
let fallback = false;

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return fallback;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useShowAllSections(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => false);
  const set = (next: boolean) => {
    fallback = next;
    try {
      if (next) window.localStorage.setItem(KEY, "1");
      else window.localStorage.removeItem(KEY);
    } catch {
      // Storage blocked: the in-memory value above holds for this page.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}

/** An Overview section the stage hasn't reached: shown when `show`, or when the user turned on Show all sections. */
export function GatedSection({ show, children }: { show: boolean; children: ReactNode }) {
  const [all] = useShowAllSections();
  return show || all ? <>{children}</> : null;
}
