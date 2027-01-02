"use client";

// The dialog for a decline that saved but whose message did not go.

import { primaryButton, textButton } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";

export function SendFailedDialog({ open, name, error, pending, onClose, onRetry }: { open: boolean; name: string; error: string; pending: boolean; onClose: () => void; onRetry: () => void }) {
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title="Declined, message not sent" testId="move-dialog">
      <p className="text-base" data-testid="send-failed">
        {name} is declined. The decision message was not sent.
      </p>
      <div className="mt-3">
        <ErrorBox>{error}</ErrorBox>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} disabled={pending} onClick={onClose}>
          Close
        </button>
        <button type="button" className={primaryButton} disabled={pending} onClick={onRetry}>
          {pending ? "Retrying…" : "Retry"}
        </button>
      </div>
    </Dialog>
  );
}
