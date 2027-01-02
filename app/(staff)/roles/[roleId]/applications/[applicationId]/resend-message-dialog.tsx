"use client";

// The "Send again?" confirmation for a message that was never confirmed.

import { useState, useTransition } from "react";
import type { MessageItem } from "@/data/access/messages";
import { resendMessageAction, type SendResult } from "../../../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";
import { shownStatus, STATUS_ANNOUNCEMENT } from "@/components/messages/message-status-announcement";

/**
 * Story 6.10: a stuck Sending message 23 hours or more old may have reached the
 * candidate, and the email service may no longer recognise it as a repeat.
 * Send again only after the sender ticks that they checked it wasn't received.
 */
export function ResendDialog({ open, onClose, message: m }: { open: boolean; onClose: () => void; message: MessageItem }) {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();

  function resend() {
    setError(null);
    startSending(async () => {
      let result: SendResult;
      try {
        result = await resendMessageAction(m.id, checked);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(STATUS_ANNOUNCEMENT[shownStatus(result.data)]);
      } else setError(result.error.message);
    });
  }

  return (
    <Dialog open={open} onClose={() => (sending ? undefined : onClose())} title="Send again?" testId="resend-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!sending && checked) resend();
        }}
      >
        <p className="text-base">
          &ldquo;{m.subject}&rdquo; to {m.toEmail} was never confirmed, and it may have reached the candidate. Sending again could give them a second copy.
        </p>
        <label className="flex items-center gap-1.5 text-base">
          <input type="checkbox" checked={checked} disabled={sending} onChange={(e) => setChecked(e.target.checked)} />
          I&apos;ve checked the candidate didn&apos;t receive it
        </label>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={sending} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={sending || !checked}>
            {sending ? "Sending…" : "Send again"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
