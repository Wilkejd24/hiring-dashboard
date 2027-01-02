"use client";

// The one dialog that asks why before a move is saved, and for a decline offers to tell the candidate.

import { useState, useTransition } from "react";
import type { TemplateOption } from "@/data/access/messages";
import { moveAction } from "@/app/(staff)/roles/move-actions";
import type { FormState } from "../../data/access/hiring-action-guard";
import { announceDecision, announceStageMove } from "./move-announcements";
import { button, inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";
import type { Candidate, Move } from "./move-wording";
import { DeclineTellFields } from "./decline-tell-fields";
import { SendFailedDialog } from "./send-failed-dialog";
import { useDeclineMessage } from "./use-decline-message";

/** Story 13: what the Decline dialog needs to tell the candidate in the same step. */
export type TellInfo = { canSend: boolean; email: string | null; templates: TemplateOption[] };

/**
 * E02-UX-68..70: a required reason; the verb button stays disabled until it has a non-space character.
 * Story 13 (E07-REQ-50..55): Decline also offers to send the decision message now (default, the "Not moving
 * forward" template filled and editable), to leave the candidate in the decision batch, or to send nothing (saved with
 * the decline). The decline is recorded
 * first, then the message goes through the existing send action; if the send fails the decline stays and Retry
 * tries the message again.
 */
export function ReasonDialog({
  onMoved,
  move,
  candidate,
  onClose,
  initialReason = "",
  tell,
  onFlow,
  defaultChoice = "now",
}: {
  move: Move | null;
  candidate: Candidate;
  onClose: () => void;
  /** Story 17.1: the move was saved (before `onClose`); the board keeps the card where it is. */
  onMoved?: () => void;
  /** E03-REQ-47: a reason prefilled from the vote that offered this move. */
  initialReason?: string;
  tell?: TellInfo;
  onFlow?: (active: boolean) => void;
  /** Story 17.3: from the list nothing is sent unless the person chooses to send. */
  defaultChoice?: "now" | "batch";
}) {
  const [reason, setReason] = useState(initialReason);
  // The server decided this move needs a reason after all (the stage changed under the menu): the box turns required.
  const [reasonRequired, setReasonRequired] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const declining = move?.kind === "decline";
  const message = useDeclineMessage({ candidate, tell, declining, defaultChoice });
  const { writing, choice, initialChoice, subject, body, filled, drafting, sendNow, sentNote } = message;
  // The decline is recorded; the message was not sent (E07-REQ-53). `recorded`: the message row exists, so Retry resends it.
  const [sendFailed, setSendFailed] = useState<{ error: string; recorded: boolean } | null>(null);
  const typed = reason.trim() !== initialReason.trim() || choice !== initialChoice || (writing && (subject !== filled.subject || body !== filled.body));
  useUnsavedGuard(move !== null && typed && sendFailed === null && !pending, "Discard this unsaved move?");

  function submit() {
    if (!move) return;
    setError(null);
    if (writing) onFlow?.(true);
    startTransition(async () => {
      let result: FormState;
      try {
        const noMessage = declining && choice === "none";
        result = await moveAction(candidate.applicationId, { kind: move.kind, stageId: move.stageId, fromStageId: move.fromStageId, reason, noMessage });
      } catch {
        setError({ message: COULD_NOT_SAVE });
        return;
      }
      if (result?.ok) {
        onMoved?.();
        if (writing) {
          const failed = await sendNow(false);
          if (failed) {
            announceSaved(move.done);
            setSendFailed(failed);
            return;
          }
          announceSaved(sentNote.current);
          onClose();
          return;
        }
        announceSaved(declining && choice === "none" ? "Declined. Nothing will be sent." : move.done);
        onClose();
        // E05-REQ-38: after a decline or a hire the profile offers a decision message (unless this dialog already did).
        if ((declining && !tell && choice !== "none") || move.kind === "hire") announceDecision(candidate.applicationId, move.kind === "hire" ? "hired" : "declined");
        // Story 9.6 (E09-REQ-24): a move to a stage with a suggested message offers it; nothing is sent.
        if (move.kind === "stage" && move.stageId) announceStageMove(candidate.applicationId, move.stageId);
      } else if (result) {
        if (result.error.fields?.reason) setReasonRequired(true);
        setError({ message: result.error.message, field: result.error.fields?.reason });
      }
    });
  }

  function retrySend() {
    if (!sendFailed) return;
    const { recorded } = sendFailed;
    startTransition(async () => {
      const failed = await sendNow(recorded);
      if (failed) setSendFailed(failed);
      else {
        announceSaved("Message sent");
        onClose();
      }
    });
  }

  if (sendFailed) {
    return <SendFailedDialog open={move !== null} name={candidate.name} error={sendFailed.error} pending={pending} onClose={onClose} onRetry={retrySend} />;
  }

  const optional = move?.optionalReason === true && !reasonRequired;
  const messageReady = !writing || (subject.trim() !== "" && body.trim() !== "" && !drafting);
  return (
    <Dialog open={move !== null} onClose={() => (pending ? undefined : onClose())} title={move?.title ?? ""} testId="move-dialog">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if ((reason.trim() || optional) && messageReady) submit();
        }}
        noValidate
      >
        <p className="text-sm text-text-muted">
          {candidate.name} · from {candidate.stageText}
        </p>
        <label htmlFor="move-reason" className="mt-3 mb-1 block text-sm font-semibold">
          Reason
        </label>
        <textarea
          id="move-reason"
          rows={3}
          value={reason}
          maxLength={optional ? 300 : 1000}
          onChange={(e) => setReason(e.target.value)}
          placeholder={move?.placeholder}
          aria-invalid={error?.field ? true : undefined}
          aria-describedby={error?.field ? "move-reason-error" : "move-reason-hint"}
          className={inputClass}
        />
        <p id="move-reason-hint" className="mt-1 text-sm text-text-muted">
          {optional ? "Optional note, up to 300 characters. Shown on the timeline." : "Required. Saved in the history."}
        </p>
        <FieldError id="move-reason-error" message={error?.field} />
        <DeclineTellFields declining={declining} tell={tell} message={message} candidate={candidate} pending={pending} />
        {error && !error.field ? (
          <div className="mt-3">
            <ErrorBox>{error.message}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={move?.kind === "decline" ? button({ variant: "danger" }) : primaryButton} disabled={pending || (reason.trim() === "" && !optional) || !messageReady}>
            {pending ? `${move?.verb}…` : move?.verb}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
