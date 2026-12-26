import { startTransition } from "react";
import type { ActionResult } from "@/data/core/result";
import { announceSaved } from "@/components/display/saved-message";

/** The saved message with Undo in it. The row it was pressed on may be gone by then, so nothing here belongs to one. */
export function announceWithUndo(message: string, undo: () => Promise<ActionResult<unknown>>, undone: string) {
  announceSaved(message, {
    label: "Undo",
    run: () =>
      startTransition(async () => {
        const result = await undo().catch(() => null);
        announceSaved(!result ? "Couldn’t undo. Check your connection." : result.ok ? undone : result.error.message, undefined, true);
      }),
  }, true);
}
