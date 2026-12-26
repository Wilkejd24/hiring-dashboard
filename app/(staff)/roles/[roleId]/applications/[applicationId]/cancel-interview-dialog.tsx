"use client";

import { useState, useTransition } from "react";
import { button, inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { cancelInterviewAction } from "./interview-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";

const NOTE_MAX = 1000;
const DESTRUCTIVE_BUTTON = button({ variant: "danger" });

/**
 * Epic 14, story 14.3 (E14-REQ-21): Cancel interview. An optional note to the candidate (up to 1,000 characters) goes in
 * the cancelled email. With no calendar connected a Google interview is cancelled in the app only, and the dialog then
 * tells the person to delete the event in Google Calendar too.
 */
export function CancelInterviewDialog({
  open,
  onClose,
  interviewId,
  title,
  when,
}: {
  open: boolean;
  onClose: () => void;
  interviewId: string;
  title: string;
  when: string;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Cancel interview" testId="cancel-interview-dialog">
      <CancelForm interviewId={interviewId} title={title} when={when} onClose={onClose} />
    </Dialog>
  );
}

function CancelForm({ interviewId, title, when, onClose }: { interviewId: string; title: string; when: string; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<{ message: string; reconnect: boolean; field?: string } | null>(null);
  const [alsoGoogle, setAlsoGoogle] = useState<{ emailed: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(note.trim() !== "" && alsoGoogle === null && !pending, "Discard your unsaved note?");

  function cancel() {
    setError(null);
    startTransition(async () => {
      let result;
      try {
        result = await cancelInterviewAction(interviewId, note);
      } catch {
        setError({ message: "Couldn't cancel the interview. Check your connection and try again.", reconnect: false });
        return;
      }
      if (!result.ok) {
        setError({ message: result.error.message, reconnect: result.error.code === "google_reconnect", field: result.error.fields?.note });
        return;
      }
      if (result.data.googleAlsoNeeded) {
        setAlsoGoogle({ emailed: result.data.emailed });
        return;
      }
      announceSaved("Interview cancelled");
      onClose();
    });
  }

  if (alsoGoogle !== null) {
    return (
      <div data-testid="cancel-also-google">
        <p className="text-base">{alsoGoogle.emailed ? "Interview cancelled. The candidate has been told." : "Interview cancelled."}</p>
        <p className="text-base">Also delete it in Google Calendar so Google tells the interviewers.</p>
        <div className="mt-4 flex justify-end">
          <button type="button" className={primaryButton} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) cancel();
      }}
      className="flex flex-col gap-3"
    >
      <p className="m-0 text-base">
        {title} on {when}. Everyone invited is told it is cancelled.
      </p>
      <div>
        <label htmlFor="cancel-interview-note" className="mb-1 block text-sm font-semibold">
          Note to the candidate (optional)
        </label>
        <textarea
          id="cancel-interview-note"
          rows={3}
          className={inputClass}
          value={note}
          maxLength={NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          aria-invalid={error?.field ? true : undefined}
          aria-describedby={error?.field ? "cancel-interview-note-error" : undefined}
        />
        <FieldError id="cancel-interview-note-error" message={error?.field} />
      </div>
      {error ? (
        <div role="alert" data-testid="cancel-failure">
          <ErrorBox>{error.message}</ErrorBox>
          {error.reconnect ? (
            <p className="mt-2 text-sm">
              <a href="/settings/calendar" className="font-semibold text-accent underline underline-offset-4">
                Reconnect Google Calendar
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose} disabled={pending}>
          Keep interview
        </button>
        <button type="submit" className={DESTRUCTIVE_BUTTON} disabled={pending} data-testid="confirm-cancel-interview">
          {pending ? "Cancelling…" : "Cancel interview"}
        </button>
      </div>
    </form>
  );
}

