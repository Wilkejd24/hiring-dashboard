"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Stage } from "@/src/hiring/setup-definition";
import { v7 as uuidv7 } from "uuid";
import type { TemplateOption } from "@/src/access/messages";
import { defaultDecisionTemplate } from "@/src/comms/model";
import { moveAction, type FormState, type MoveKind } from "../../../actions";
import { draftMessageAction, retryMessageAction, sendMessageAction } from "../../../message-actions";
import { announceDecision, announceStageMove } from "./messages-card";
import { openProfileDialog } from "./profile-dialogs";
import { button, menu as menuLook, menuItem } from "@/app/ui/styles";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../ui";

export type Candidate = { applicationId: string; name: string; firstName: string; stageText: string };

/** E02-UX-68: one reason dialog for every move. */
export type Move = { kind: MoveKind; stageId?: string; fromStageId?: string; title: string; placeholder: string; verb: string; done: string; optionalReason?: boolean };

export function moves(c: Candidate) {
  const first = c.firstName;
  return {
    // Story 14 (E07-REQ-56): a move to a later stage of the application's own version needs no reason.
    stage: (stage: Stage, forward = false): Move => ({
      kind: "stage",
      optionalReason: forward,
      stageId: stage.id,
      title: `Move to ${stage.name}`,
      placeholder: `Why move ${first} to ${stage.name}?`,
      verb: "Move",
      done: `Moved to ${stage.name}`,
    }),
    decline: { kind: "decline", title: `Decline ${c.name}`, placeholder: `Why are you declining ${first}?`, verb: "Decline", done: "Declined" } as Move,
    withdrew: {
      kind: "withdrew",
      title: "Record withdrawal",
      placeholder: `What reason did ${first} give?`,
      verb: "Record withdrawal",
      done: "Withdrawal recorded",
    } as Move,
    hire: {
      kind: "hire",
      title: "Record hire",
      placeholder: `Why is ${first} the hire? (for example, the consistory vote)`,
      verb: "Record hire",
      done: "Hire recorded",
    } as Move,
    reopen: {
      kind: "reopen",
      title: "Reopen application",
      placeholder: "Why are you reopening? (for example, declined by mistake)",
      verb: "Reopen",
      done: "Application reopened",
    } as Move,
  };
}

/**
 * E02-UX-65..67: Move ▾ for an active application: the stages of its own setup
 * version (the current one shown, not selectable), then the end items, then
 * the older-version hint.
 */
export function MoveMenu({
  candidate,
  stages,
  currentStageId,
  setupVersion,
  currentSetupVersion,
  defaultOpen = false,
  tell,
  visible = true,
  onFlow,
}: {
  candidate: Candidate;
  stages: Stage[];
  currentStageId: string;
  setupVersion: number;
  currentSetupVersion: number;
  /** E07-REQ-17: open=move opens the menu on load. */
  defaultOpen?: boolean;
  /** Story 13: lets Decline tell the candidate in the same dialog. */
  tell?: TellInfo;
  /** False once the application has ended: only a decline-and-tell still in progress keeps the dialog alive. */
  visible?: boolean;
  /** True while a decline is being saved and its message sent, so the parent keeps this mounted. */
  onFlow?: (active: boolean) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [move, setMove] = useState<Move | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const m = moves(candidate);

  // Closes on Esc or an outside click; focus starts on the first item (Component patterns: Menu).
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const choose = (next: Move) => {
    setOpen(false);
    setMove(next);
  };
  const item = `${menuItem} focus:bg-surface-subtle`;
  const label = "eyebrow px-3 py-1";

  return (
    <div ref={wrapper} className="relative max-[759px]:flex-1">
      <button
        ref={button}
        type="button"
        hidden={!visible}
        className={`${primaryButton} max-[759px]:w-full`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        Move ▾
      </button>
      {open && visible ? (
        <div
          ref={menu}
          role="menu"
          aria-label="Move"
          className={`absolute top-11 right-0 z-30 max-h-[70vh] w-64 overflow-y-auto max-[759px]:top-auto max-[759px]:right-auto max-[759px]:bottom-full max-[759px]:left-0 max-[759px]:mb-2 ${menuLook}`}
          onKeyDown={(e) => {
            const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])"));
            const i = all.indexOf(document.activeElement as HTMLElement);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              all[(i + 1) % all.length]?.focus();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              all[(i - 1 + all.length) % all.length]?.focus();
            }
          }}
        >
          <div role="group" aria-labelledby="move-to-stage">
            <div id="move-to-stage" className={label}>
              Move to stage
            </div>
            {stages.map((s) =>
              s.id === currentStageId ? (
                <div key={s.id} role="menuitem" aria-disabled="true" className={`${item} cursor-default text-text-muted hover:bg-transparent`}>
                  {s.name} · current
                </div>
              ) : (
                <button
                  key={s.id}
                  type="button"
                  role="menuitem"
                  className={item}
                  onClick={() => {
                    const here = stages.findIndex((x) => x.id === currentStageId);
                    choose(m.stage(s, here >= 0 && here < stages.indexOf(s)));
                  }}
                >
                  {s.name}
                </button>
              ),
            )}
          </div>
          <hr className="my-1 border-divider" />
          <div role="group" aria-labelledby="end-application">
            <div id="end-application" className={label}>
              End application
            </div>
            <button type="button" role="menuitem" className={item} onClick={() => choose(m.decline)}>
              Decline…
            </button>
            <button type="button" role="menuitem" className={item} onClick={() => choose(m.withdrew)}>
              Withdrew…
            </button>
            <button type="button" role="menuitem" className={item} onClick={() => {
                // Story 8.1: Record hire has its own dialog (start date, close this role), kept in the profile header.
                setOpen(false);
                openProfileDialog("hire");
              }}>
              Record hire…
            </button>
          </div>
          {setupVersion < currentSetupVersion ? (
            <p className="m-0 px-3 pt-1.5 text-xs font-semibold text-text-muted" data-testid="older-version-hint">
              On setup version {setupVersion}. Stages added later aren&apos;t available.
            </p>
          ) : null}
        </div>
      ) : null}
      <ReasonDialog
        key={move ? `${move.kind}:${move.stageId ?? ""}` : "none"}
        move={move}
        candidate={candidate}
        tell={tell}
        onFlow={onFlow}
        onClose={() => {
          setMove(null);
          onFlow?.(false);
          button.current?.focus();
        }}
      />
    </div>
  );
}

/** E02-UX-71: Reopen… in place of Move ▾ for a Declined or Withdrew application in an Open or On Hold role. */
export function ReopenButton({ candidate }: { candidate: Candidate }) {
  const [move, setMove] = useState<Move | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${secondaryButton} max-[759px]:min-h-11 max-[759px]:flex-1`}
        onClick={() => setMove(moves(candidate).reopen)}
      >
        Reopen…
      </button>
      <ReasonDialog
        key={move ? "open" : "closed"}
        move={move}
        candidate={candidate}
        onClose={() => {
          setMove(null);
          button.current?.focus();
        }}
      />
    </>
  );
}

/** E03-REQ-47 (story 3.4): the move a recorded vote offers. */
export type OfferedMove = { kind: "stage"; stage: Stage } | { kind: "hire" } | { kind: "decline" };

/**
 * E03-REQ-47: a button that opens the same reason dialog as Move ▾, with the
 * move chosen and the reason prefilled. Nothing changes until the dialog's
 * own button is pressed.
 */
export function OfferedMoveButton({ candidate, offer, reason }: { candidate: Candidate; offer: OfferedMove; reason: string }) {
  const [move, setMove] = useState<Move | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const m = moves(candidate);
  const chosen = offer.kind === "stage" ? m.stage(offer.stage) : offer.kind === "hire" ? m.hire : m.decline;
  const label = offer.kind === "stage" ? `${chosen.title}…` : offer.kind === "hire" ? "Record hire…" : "Decline…";
  return (
    <>
      <button
        ref={button}
        type="button"
        className={secondaryButton}
        onClick={() => (offer.kind === "hire" ? openProfileDialog("hire", reason) : setMove(chosen))}
        data-testid="offered-move"
      >
        {label}
      </button>
      <ReasonDialog
        key={move ? "open" : "closed"}
        move={move}
        candidate={candidate}
        initialReason={reason}
        onClose={() => {
          setMove(null);
          button.current?.focus();
        }}
      />
    </>
  );
}

/** Story 13: what the Decline dialog needs to tell the candidate in the same step. */
export type TellInfo = { canSend: boolean; email: string | null; templates: TemplateOption[] };

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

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
  const declineTemplate = mayTell && tell ? defaultDecisionTemplate(tell.templates, "declined") : null;
  const [drafting, setDrafting] = useState(declineTemplate !== null);
  // The decline is recorded; the message was not sent (E07-REQ-53). `recorded`: the message row exists, so Retry resends it.
  const [sendFailed, setSendFailed] = useState<{ error: string; recorded: boolean } | null>(null);
  const writing = mayTell && choice === "now";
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
