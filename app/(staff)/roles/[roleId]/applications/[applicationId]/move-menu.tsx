"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Stage } from "@/src/hiring/setup-definition";
import { moveAction, type FormState, type MoveKind } from "../../../actions";
import { announceDecision } from "./messages-card";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../ui";

export type Candidate = { applicationId: string; name: string; firstName: string; stageText: string };

/** E02-UX-68: one reason dialog for every move. */
type Move = { kind: MoveKind; stageId?: string; title: string; placeholder: string; verb: string; done: string };

function moves(c: Candidate) {
  const first = c.firstName;
  return {
    stage: (stage: Stage): Move => ({
      kind: "stage",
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
}: {
  candidate: Candidate;
  stages: Stage[];
  currentStageId: string;
  setupVersion: number;
  currentSetupVersion: number;
  /** E07-REQ-17: open=move opens the menu on load. */
  defaultOpen?: boolean;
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
  const item = "block w-full px-3.5 py-2 text-left text-sm hover:bg-porcelain focus:bg-porcelain";
  const label = "eyebrow px-3.5 py-1";

  return (
    <div ref={wrapper} className="relative max-[759px]:flex-1">
      <button
        ref={button}
        type="button"
        className={`${primaryButton} max-[759px]:min-h-11 max-[759px]:w-full`}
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
      {open ? (
        <div
          ref={menu}
          role="menu"
          aria-label="Move"
          className="absolute top-11 right-0 z-30 max-h-[70vh] w-64 overflow-y-auto rounded-lg max-[759px]:top-auto max-[759px]:right-auto max-[759px]:bottom-full max-[759px]:left-0 max-[759px]:mb-2 border border-[#cfc4ad] bg-white py-1.5 shadow-[0_8px_24px_rgba(48,47,46,0.15)]"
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
                <div key={s.id} role="menuitem" aria-disabled="true" className={`${item} cursor-default text-[#8b8885] hover:bg-white`}>
                  {s.name} · current
                </div>
              ) : (
                <button key={s.id} type="button" role="menuitem" className={item} onClick={() => choose(m.stage(s))}>
                  {s.name}
                </button>
              ),
            )}
          </div>
          <hr className="my-1.5 border-alabaster" />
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
            <button type="button" role="menuitem" className={item} onClick={() => choose(m.hire)}>
              Record hire…
            </button>
          </div>
          {setupVersion < currentSetupVersion ? (
            <p className="m-0 px-3.5 pt-1.5 text-xs font-semibold text-[#6d6a66]" data-testid="older-version-hint">
              On setup version {setupVersion}. Stages added later aren&apos;t available.
            </p>
          ) : null}
        </div>
      ) : null}
      <ReasonDialog
        key={move ? `${move.kind}:${move.stageId ?? ""}` : "none"}
        move={move}
        candidate={candidate}
        onClose={() => {
          setMove(null);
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
      <button ref={button} type="button" className={secondaryButton} onClick={() => setMove(chosen)} data-testid="offered-move">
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

/** E02-UX-68..70: a required reason; the verb button stays disabled until it has a non-space character. */
function ReasonDialog({
  move,
  candidate,
  onClose,
  initialReason = "",
}: {
  move: Move | null;
  candidate: Candidate;
  onClose: () => void;
  /** E03-REQ-47: a reason prefilled from the vote that offered this move. */
  initialReason?: string;
}) {
  const [reason, setReason] = useState(initialReason);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!move) return;
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await moveAction(candidate.applicationId, { kind: move.kind, stageId: move.stageId, reason });
      } catch {
        setError({ message: "Couldn't save. Check your connection and try again." });
        return;
      }
      if (result?.ok) {
        announceSaved(move.done);
        onClose();
        // E05-REQ-38: after a decline or a hire, the Messages card offers a decision message.
        if (move.kind === "decline" || move.kind === "hire") announceDecision(candidate.applicationId, move.kind === "hire" ? "hired" : "declined");
      } else if (result) {
        setError({ message: result.error.message, field: result.error.fields?.reason });
      }
    });
  }

  return (
    <Dialog open={move !== null} onClose={onClose} title={move?.title ?? ""} testId="move-dialog">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim()) submit();
        }}
        noValidate
      >
        <p className="text-sm text-[#6d6a66]">
          {candidate.name} · from {candidate.stageText}
        </p>
        <label htmlFor="move-reason" className="mt-3 mb-1 block text-sm font-semibold">
          Reason
        </label>
        <textarea
          id="move-reason"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={move?.placeholder}
          aria-invalid={error?.field ? true : undefined}
          aria-describedby={error?.field ? "move-reason-error" : "move-reason-hint"}
          className={inputClass}
        />
        <p id="move-reason-hint" className="mt-1 text-sm text-[#6d6a66]">
          Required. Saved in the history.
        </p>
        <FieldError id="move-reason-error" message={error?.field} />
        {error && !error.field ? (
          <div className="mt-3">
            <ErrorBox>{error.message}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending || reason.trim() === ""}>
            {pending ? `${move?.verb}…` : move?.verb}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
