"use client";

// Running a server action from a form: what is said when it saved, and the error kept to show when it did not.

import { useState, useTransition } from "react";
import type { ActionResult } from "@/data/core/result";
import { announceSaved } from "@/components/display/saved-message";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

export type SaveError = { message: string; fields: Record<string, string>; code?: string };

/** "offline" is no server's code: the request never got an answer. */
const OFFLINE: SaveError = { code: "offline", message: COULD_NOT_SAVE, fields: {} };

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
  return { save, pending, error, setError, fixed, clear: () => setError(null) };
}
