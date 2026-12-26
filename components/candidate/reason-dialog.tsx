"use client";

// The one dialog that asks why before a move is saved, and for a decline offers to tell the candidate.

import { useEffect, useRef, useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import type { TemplateOption } from "@/data/access/messages";
import { defaultDecisionTemplate } from "@/data/comms/model";
import { moveAction } from "@/app/(staff)/roles/move-actions";
import type { FormState } from "../../data/access/hiring-action-guard";
import { draftMessageAction, retryMessageAction, sendMessageAction } from "@/app/(staff)/roles/message-actions";
import { announceDecision, announceStageMove } from "./move-announcements";
import { button, inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { CONNECTION } from "@/components/forms/connection-error";
import type { Candidate, Move } from "./move-wording";

/** Story 13: what the Decline dialog needs to tell the candidate in the same step. */
export type TellInfo = { canSend: boolean; email: string | null; templates: TemplateOption[] };

/**
 * E02-UX-68..70: a required reason; the verb button stays disabled until it has a non-space character.
 * Story 13 (E07-REQ-50..55): Decline also offers to send the decision message now (default, the "Not moving
 * forward" template filled and editable) or to leave the candidate in the decision batch. The decline is recorded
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
  const declining = move?.kind === "decline" && tell !== undefined;
  const mayTell = declining && tell.canSend && tell.email !== null;
  const [choice, setChoice] = useState<"now" | "batch">(defaultChoice);
  const [messageId] = useState(() => uuidv7());
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [filled, setFilled] = useState({ subject: "", body: "" });
  const declineTemplate = mayTell && tell ? defaultDecisionTemplate(tell.templates, "declined") : null;
  const [drafting, setDrafting] = useState(declineTemplate !== null);
  // The decline is recorded; the message was not sent (E07-REQ-53). `recorded`: the message row exists, so Retry resends it.
  const [sendFailed, setSendFailed] = useState<{ error: string; recorded: boolean } | null>(null);
  const writing = mayTell && choice === "now";
  const typed = reason.trim() !== initialReason.trim() || choice !== defaultChoice || (writing && (subject !== filled.subject || body !== filled.body));
  useUnsavedGuard(move !== null && typed && sendFailed === null && !pending, "Discard this unsaved move?");
  const sentNote = useRef("Declined and message sent");

  // E07-REQ-51: the Not moving forward template, filled for the candidate by the server, once when the dialog opens.
  const drafted = useRef(false);
  useEffect(() => {
    if (!declineTemplate || drafted.current) return;
    drafted.current = true;
    const template = declineTemplate;
    draftMessageAction(candidate.applicationId, template.id)
      .then((result) => {
        if (!result.ok) return;
        setTemplateId(template.id);
        setSubject(result.data.subject);
        setBody(result.data.body);
        setFilled({ subject: result.data.subject, body: result.data.body });
      })
      .catch(() => {})
      .finally(() => setDrafting(false));
  }, [declineTemplate, candidate.applicationId]);

  async function sendNow(recorded: boolean): Promise<{ error: string; recorded: boolean } | null> {
    try {
      const result = recorded
        ? await retryMessageAction(messageId)
        : await sendMessageAction(candidate.applicationId, { messageId, templateId, kind: "decision", subject, body });
      if (!result.ok) return { error: result.error.message, recorded };
      if (result.data.status === "failed") return { error: "The message couldn't be sent.", recorded: true };
      sentNote.current =
        result.data.status === "sent"
          ? "Declined and message sent"
          : result.data.status === "scheduled"
            ? "Declined. The message goes in 5 minutes unless you cancel it on the profile."
            : "Declined. The message is recorded; sending isn't confirmed yet.";
      return null;
    } catch {
      return { error: CONNECTION, recorded };
    }
  }

  function submit() {
    if (!move) return;
    setError(null);
    if (writing) onFlow?.(true);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await moveAction(candidate.applicationId, { kind: move.kind, stageId: move.stageId, fromStageId: move.fromStageId, reason });
      } catch {
        setError({ message: "Couldn't save. Check your connection and try again." });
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
        announceSaved(move.done);
        onClose();
        // E05-REQ-38: after a decline or a hire the profile offers a decision message (unless this dialog already did).
        if ((move.kind === "decline" && !declining) || move.kind === "hire") announceDecision(candidate.applicationId, move.kind === "hire" ? "hired" : "declined");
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
    return (
      <Dialog open={move !== null} onClose={() => (pending ? undefined : onClose())} title="Declined, message not sent" testId="move-dialog">
        <p className="text-base" data-testid="send-failed">
          {candidate.name} is declined. The decision message was not sent.
        </p>
        <div className="mt-3">
          <ErrorBox>{sendFailed.error}</ErrorBox>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} disabled={pending} onClick={onClose}>
            Close
          </button>
          <button type="button" className={primaryButton} disabled={pending} onClick={retrySend}>
            {pending ? "Retrying…" : "Retry"}
          </button>
        </div>
      </Dialog>
    );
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
        {declining && tell.canSend && tell.email === null ? (
          <p className="mt-3 text-sm text-text-muted" data-testid="decline-no-email">
            No email address — log a contact when you tell them.
          </p>
        ) : null}
        {mayTell ? (
          <fieldset className="mt-3" data-testid="decline-tell">
            <legend className="eyebrow">Tell {candidate.firstName}</legend>
            <div className="mt-1 flex flex-col gap-1 text-base">
              <label className="flex items-center gap-1.5">
                <input type="radio" name="decline-tell" checked={choice === "now"} disabled={pending} onChange={() => setChoice("now")} />
                Send the decision message now
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" name="decline-tell" checked={choice === "batch"} disabled={pending} onChange={() => setChoice("batch")} />
                Add to the decision batch
              </label>
            </div>
            {choice === "now" ? (
              <div className="mt-2 flex flex-col gap-2">
                <p className="text-sm">
                  <span className="eyebrow">To</span> {tell.email}
                </p>
                <div>
                  <label htmlFor="decline-subject" className="eyebrow block">
                    Subject
                  </label>
                  <input id="decline-subject" className={inputClass} value={subject} maxLength={200} disabled={pending || drafting} onChange={(e) => setSubject(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="decline-body" className="eyebrow block">
                    Message
                  </label>
                  <textarea id="decline-body" rows={6} className={inputClass} value={body} disabled={pending || drafting} onChange={(e) => setBody(e.target.value)} />
                </div>
                {!drafting && (subject.trim() === "" || body.trim() === "") ? (
                  <p className="text-sm text-text-muted" data-testid="decline-write-hint">
                    Write the subject and message, or choose the decision batch.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="mt-1 text-sm text-text-muted">Nothing is sent now. {candidate.firstName} stays in the Not told list until the batch is sent.</p>
            )}
          </fieldset>
        ) : null}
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
