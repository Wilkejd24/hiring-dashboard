"use client";

import { useState, useTransition } from "react";
import { sendLaterValue } from "@/data/comms/send-later";
import { cancelMessageAction, rescheduleMessageAction, sendNowAction } from "../../../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { shownStatus } from "@/components/messages/message-status-announcement";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { CONNECTION } from "@/components/forms/connection-error";
import { SendTimeFields } from "@/components/messages/send-time-fields";

const said = (data: object | undefined) => data && shownStatus(data as Parameters<typeof shownStatus>[0]);

// What can be done with a message that is waiting to be sent: send it now, change its time, or cancel it.

/** Epic 16, story 9: the parts of sending a message later and with files. */

/** Send now, Change time and Cancel on a message set to send later (waiting or held). */
export function SendLaterActions({ messageId, scheduledFor }: { messageId: string; scheduledFor: Date }) {
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [pending, startTransition] = useTransition();

  function run(action: (id: string) => Promise<{ ok: boolean; data?: object; error?: { message: string } }>, done: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action(messageId);
        if (!result.ok) setError(result.error?.message ?? CONNECTION);
        else if (said(result.data) === "failed") setError("The message couldn't be sent. Use Try again below.");
        else if (said(result.data) === "sending") setError("The message is recorded; sending isn't confirmed yet.");
        else announceSaved(done);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button type="button" className={secondaryButton} disabled={pending} onClick={() => run(sendNowAction, "Message sent")}>
          Send now
        </button>
        <button type="button" className={secondaryButton} disabled={pending} onClick={() => setChanging(true)}>
          Change time
        </button>
        <button type="button" className={textButton} disabled={pending} onClick={() => run(cancelMessageAction, "Message cancelled")}>
          Cancel message
        </button>
      </div>
      {changing ? <ChangeTimeDialog messageId={messageId} scheduledFor={scheduledFor} onClose={() => setChanging(false)} /> : null}
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}

function ChangeTimeDialog({ messageId, scheduledFor, onClose }: { messageId: string; scheduledFor: Date; onClose: () => void }) {
  const [when, setWhen] = useState(() => sendLaterValue(new Date(scheduledFor)));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged(when) && !saving, "Discard this unsaved time?");
  return (
    <Dialog open onClose={() => (saving ? undefined : onClose())} title="Change time" testId="change-time-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startSaving(async () => {
            try {
              const result = await rescheduleMessageAction(messageId, when);
              if (result.ok) {
                onClose();
                announceSaved("Time changed");
              } else setError(result.error.message);
            } catch {
              setError(CONNECTION);
            }
          });
        }}
      >
        <SendTimeFields value={when} onChange={setWhen} disabled={saving} />
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving…" : "Save time"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
