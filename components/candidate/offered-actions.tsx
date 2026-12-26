"use client";

import { useRef, useState, useTransition } from "react";
import { cancelOfferAction, confirmRequestAction, copySchedulingLinkAction } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/offer-actions";
import { ScheduleInterviewDialog } from "@/components/interviews/schedule-interview-dialog";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";

/** What Confirm says afterwards, the calendar warnings included (also used on Today). */
export function confirmedMessage(result: { busyWarning: boolean; unreadable: string[] }): string {
  if (result.busyWarning) return "Confirmed. Note: someone is busy then. Invites sent.";
  return result.unreadable.length > 0 ? `Confirmed. Couldn't read ${result.unreadable.join(" and ")}'s calendar. Invites sent.` : "Confirmed. Invites sent.";
}

export type OfferedActionsContext = { applicationId: string; candidateName: string; hasEmail: boolean; stageName: string };

/**
 * Epic 14, story 14.5 (E14-REQ-45, 46): the buttons on an offered interview's card row. "Copy scheduling
 * link" makes the candidate's personal `/my` link (the same kind as the emailed one) to paste into a text or
 * an email. "Offer new times" opens the Schedule interview dialog in pick mode for this interview; "Cancel"
 * withdraws the times and tells the candidate, with an optional note.
 */
export function OfferedActions({ interviewId, title, context, requested = null }: { interviewId: string; title: string; context: OfferedActionsContext; requested?: { passed: boolean; backup: boolean; hideConfirm?: boolean } | null }) {
  const [offerOpen, setOfferOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | undefined>();
  const [link, setLink] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(cancelOpen && note.trim() !== "" && !pending, "Discard your unsaved note?");
  const offerButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  function copy() {
    setError(null);
    setLink(null);
    startTransition(async () => {
      let result;
      try {
        result = await copySchedulingLinkAction(interviewId);
      } catch {
        setError("Couldn't make the link. Check your connection and try again.");
        return;
      }
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      try {
        await navigator.clipboard.writeText(result.data.url);
        announceSaved("Scheduling link copied");
      } catch {
        // No clipboard (an older browser, a blocked page): show the link to copy by hand.
        setLink(result.data.url);
      }
    });
  }

  function confirm(which?: "backup") {
    setError(null);
    startTransition(async () => {
      let result;
      try {
        result = await confirmRequestAction(interviewId, which);
      } catch {
        setError("Couldn't confirm. Check your connection and try again.");
        return;
      }
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      announceSaved(confirmedMessage(result.data));
    });
  }

  function cancel() {
    setNoteError(undefined);
    startTransition(async () => {
      let result;
      try {
        result = await cancelOfferAction(interviewId, note);
      } catch {
        setNoteError("Couldn't withdraw the times. Check your connection and try again.");
        return;
      }
      if (result.ok) {
        announceSaved("Times withdrawn");
        setCancelOpen(false);
        return;
      }
      setNoteError(result.error.fields?.note ?? result.error.message);
    });
  }

  return (
    <div className="mt-1 flex flex-col gap-2" data-testid="offered-actions">
      <div className="flex flex-wrap gap-2">
        {requested && !requested.passed && !requested.hideConfirm ? (
          <button type="button" className={primaryButton} onClick={() => confirm()} disabled={pending} data-testid="confirm-request">
            {pending ? "Confirming…" : "Confirm"}
          </button>
        ) : null}
        {requested?.backup ? (
          <button type="button" className={secondaryButton} onClick={() => confirm("backup")} disabled={pending} data-testid="confirm-backup">
            Confirm backup
          </button>
        ) : null}
        {requested ? null : (
          <button type="button" className={secondaryButton} onClick={copy} disabled={pending} data-testid="copy-scheduling-link">
            Copy scheduling link
          </button>
        )}
        <button ref={offerButton} type="button" className={secondaryButton} onClick={() => setOfferOpen(true)} data-testid="offer-new-times">
          {requested ? "Offer other times" : "Offer new times"}
        </button>
        <button ref={cancelButton} type="button" className={textButton} onClick={() => setCancelOpen(true)} data-testid="cancel-offer">
          Cancel
        </button>
      </div>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {link ? (
        <div>
          <label htmlFor={`link-${interviewId}`} className="mb-1 block text-xs font-semibold text-text-muted">
            Copy this link
          </label>
          <input id={`link-${interviewId}`} readOnly className={inputClass} value={link} onFocus={(e) => e.currentTarget.select()} data-testid="scheduling-link" />
        </div>
      ) : null}
      <ScheduleInterviewDialog
        open={offerOpen}
        onClose={() => {
          setOfferOpen(false);
          offerButton.current?.focus();
        }}
        applicationId={context.applicationId}
        stageName={title}
        candidateName={context.candidateName}
        hasEmail={context.hasEmail}
        offerAgain={{ interviewId }}
      />
      <Dialog
        open={cancelOpen}
        onClose={() => {
          setCancelOpen(false);
          setNote("");
          cancelButton.current?.focus();
        }}
        title="Withdraw these times?"
        testId="cancel-offer-dialog"
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pending) cancel();
          }}
        >
          <p className="text-base">{context.candidateName.split(/\s+/)[0]} gets an email saying the times are withdrawn. No calendar invite is sent.</p>
          <div>
            <label htmlFor={`cancel-note-${interviewId}`} className="mb-1 block text-sm font-semibold">
              Note to {context.candidateName.split(/\s+/)[0]} (optional)
            </label>
            <textarea id={`cancel-note-${interviewId}`} rows={3} maxLength={1000} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
            <FieldError id={`cancel-note-error-${interviewId}`} message={noteError} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={textButton} onClick={() => setCancelOpen(false)} disabled={pending}>
              Keep the times
            </button>
            <button type="submit" className={primaryButton} disabled={pending} data-testid="cancel-offer-confirm">
              {pending ? "Withdrawing…" : "Withdraw times"}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
