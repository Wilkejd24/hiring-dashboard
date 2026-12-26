"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/data/core/result";
import { announceSaved } from "@/components/display/saved-message";

export type SaveError = { message: string; fields: Record<string, string>; code?: string };

const OFFLINE: SaveError = { message: "Couldn't save. Check your connection and try again.", fields: {} };

/** Runs a server action: says what was saved, or keeps the error to show. */
export function useSave() {
  const [error, setError] = useState<SaveError | null>(null);
  const [pending, startTransition] = useTransition();
  function save<T>(call: () => Promise<ActionResult<T>>, done: string | null, after?: (data: T) => void) {
    setError(null);
    startTransition(async () => {
      const result = await call().catch(() => null);
      if (!result) return setError(OFFLINE);
      if (!result.ok) return setError({ message: result.error.message, fields: result.error.fields ?? {}, code: result.error.code });
      if (done) announceSaved(done);
      after?.(result.data);
    });
  }
  /** A field was changed: what was wrong with it is no longer said, and with nothing left the message goes too. */
  function fixed(...keys: string[]) {
    setError((was) => {
      if (!was || !keys.some((k) => k in was.fields)) return was;
      const fields = Object.fromEntries(Object.entries(was.fields).filter(([k]) => !keys.includes(k)));
      return Object.keys(fields).length > 0 ? { ...was, fields } : null;
    });
  }
  return { save, pending, error, fixed, clear: () => setError(null) };
}
