"use client";

// One change on the page: says it was saved, or keeps what to show.

import { useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";
import type { ActionResult } from "@/data/core/result";

export function useRunAct() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function act(call: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) {
    setError(null);
    start(async () => {
      const result = await call().catch(() => null);
      if (!result?.ok) return setError(result?.error.message ?? COULD_NOT_SAVE);
      announceSaved(done);
      after?.();
    });
  }
  return { act, pending, error };
}
