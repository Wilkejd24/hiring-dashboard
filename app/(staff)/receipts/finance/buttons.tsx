"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { button, textarea } from "@/components/controls/styles";
import type { ActionResult } from "@/data/core/result";
import { NOTE_MAX } from "@/data/receipts/hand-in-model";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { markPaidBackAction, sendBackAction, undoPaidBackAction } from "./actions";

function useAct() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return {
    error,
    pending,
    /** `after` returns true when it takes the person elsewhere, so this page must not be asked for again. */
    act<T>(run: () => Promise<ActionResult<T>>, done: string, after?: (data: T) => boolean | void) {
      setError("");
      startTransition(async () => {
        const result = await run().catch(() => null);
        if (!result) return setError("Couldn’t save. Check your connection and try again.");
        if (!result.ok) return setError(result.error.message);
        announceSaved(done);
        if (!after?.(result.data)) router.refresh();
      });
    },
  };
}

/** "Mark paid back", or "Mark done" when there is only church card. */
export function MarkButton({ id, paysBack, who, className = "" }: { id: string; paysBack: boolean; who: string; className?: string }) {
  const { error, pending, act } = useAct();
  return (
    <>
      <button type="button" aria-label={`${paysBack ? "Mark paid back" : "Mark done"}: ${who}`} className={`${button({ variant: paysBack ? "primary" : "secondary" })} ${className}`} disabled={pending} onClick={() => act(() => markPaidBackAction(id), paysBack ? "Marked paid back" : "Marked done")}>
        {paysBack ? "Mark paid back" : "Mark done"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}

export function UndoButton({ id, who }: { id: string; who: string }) {
  const { error, pending, act } = useAct();
  return (
    <>
      <button type="button" aria-label={`Undo: ${who}`} className={button({ variant: "secondary" })} disabled={pending} onClick={() => act(() => undoPaidBackAction(id), "Undone")}>
        Undo
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}

/** Said by the Finance list, after leaving a hand-in that has nothing left in it. */
let toSay = "";

export function CarriedMessage() {
  // After SavedMessage in the page, so that it is listening by now.
  useEffect(() => {
    if (toSay) announceSaved(toSay);
    toSay = "";
  }, []);
  return null;
}

/** `onEmptied` leaves the page in the viewer's own way; without it the Finance list simply takes this page's place. */
export function SendBack({ id, itemId, what, onSent, onEmptied }: { id: string; itemId: string; what: string; onSent?: () => void; onEmptied?: (to: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { error, pending, act } = useAct();
  useUnsavedGuard(open && note.trim() !== "" && !pending, "Discard your unsaved note?");
  const close = () => {
    setOpen(false);
    setNote("");
  };
  return (
    <>
      <button type="button" aria-label={`Send back: ${what}`} aria-haspopup="dialog" className={button({ variant: "secondary", size: "sm" })} onClick={() => setOpen(true)}>
        Send back
      </button>
      <Dialog open={open} onClose={close} title={`Send back ${what}`} testId="send-back">
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            What needs fixing?
            <textarea className={textarea} rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <p className="text-sm text-text-muted">Only this goes back to them, with your note. The rest stays with you.</p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${button({ variant: "primary" })} min-h-11`} disabled={pending || !note.trim()} onClick={() => act(() => sendBackAction(id, itemId, note), "Sent back", ({ emptied }) => {
              close();
              if (!emptied) return onSent?.();
              toSay = "Sent back";
              const list = "/receipts/finance";
              if (onEmptied) onEmptied(list);
              else {
                router.replace(list);
                router.refresh();
              }
              return true;
            })}>
              Send it back
            </button>
            <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={pending} onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
