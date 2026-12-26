"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/data/core/result";
import { announceSaved } from "@/components/display/saved-message";

export type SaveError = { code: string; message: string; fields: Record<string, string> };

const OFFLINE: SaveError = { code: "offline", message: "Couldn't save. Check your connection and try again.", fields: {} };

/** Runs a server action: says what was saved, or keeps the error to show. */
export function useSave() {
  const [error, setError] = useState<SaveError | null>(null);
  const [pending, startTransition] = useTransition();
  function save<T>(call: () => Promise<ActionResult<T>>, done: string | null, after?: (data: T) => void) {
    setError(null);
    startTransition(async () => {
      const result = await call().catch(() => null);
      if (!result) return setError(OFFLINE);
      if (!result.ok) return setError({ code: result.error.code, message: result.error.message, fields: result.error.fields ?? {} });
      if (done) announceSaved(done);
      after?.(result.data);
    });
  }
  return { save, pending, error, setError };
}
