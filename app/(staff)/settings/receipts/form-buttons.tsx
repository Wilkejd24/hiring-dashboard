"use client";

// Cancel and Save under a form in the Receipts accounts dialogs.

import { primaryButton, secondaryButton } from "@/components/controls/styles";

export function Buttons({ close, pending, submit }: { close: () => void; pending: boolean; submit: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={secondaryButton} onClick={close}>
        Cancel
      </button>
      <button type="submit" className={primaryButton} disabled={pending}>
        {pending ? "Saving…" : submit}
      </button>
    </div>
  );
}
