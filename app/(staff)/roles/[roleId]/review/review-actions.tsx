"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { button } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import type { Mentionable } from "@/data/hiring/mention-text";
import type { Stage } from "@/data/hiring/setup-definition";
import { moveAction } from "../../move-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { moves, type Candidate, type Move } from "@/components/candidate/move-wording";
import { ReasonDialog, type TellInfo } from "@/components/candidate/reason-dialog";
import { NoteDialog } from "@/components/candidate/note-dialog";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/**
 * Story 18.2: what can be done with the person on screen, then on to the next. Moving forward needs no reason and sends
 * nothing; Decline is the existing dialog with "send later" chosen, so nothing is sent unless the person chooses it.
 */
export function ReviewActions({
  candidate,
  fromStageId,
  nextStage,
  declines,
  notes,
  people,
  tell,
  decided,
  nextHref,
}: {
  candidate: Candidate;
  fromStageId: string;
  nextStage: Stage | null;
  declines: boolean;
  notes: boolean;
  people: Mentionable[];
  tell: TellInfo;
  /** Set when there is nothing left to decide about this person. */
  decided: string | null;
  nextHref: string;
}) {
  const router = useRouter();
  const [move, setMove] = useState<Move | null>(null);
  const [noting, setNoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The page redraws with the new stage before the next person arrives: hold the buttons rather than flash "Already".
  const [leaving, setLeaving] = useState(false);
  const moved = useRef(false);
  const declineButton = useRef<HTMLButtonElement>(null);

  function moveOn(stage: Stage) {
    setError(null);
    setLeaving(true);
    start(async () => {
      const failed = (message: string) => {
        setError(message);
        setLeaving(false);
      };
      try {
        const result = await moveAction(candidate.applicationId, { kind: "stage", stageId: stage.id, fromStageId, reason: "" });
        if (result && !result.ok) return failed(result.error.fields?.reason ?? result.error.message);
        announceSaved(`Moved to ${stage.name}`);
        router.push(nextHref);
      } catch {
        failed(COULD_NOT_SAVE);
      }
    });
  }

  const busy = pending || leaving;
  const secondary = button({ variant: "secondary" });
  return (
    <div
      className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface px-5 py-3 shadow-card min-[760px]:sticky min-[760px]:bottom-4 min-[760px]:z-10 max-[759px]:fixed max-[759px]:inset-x-0 max-[759px]:bottom-[var(--tabbar-h)] max-[759px]:z-20 max-[759px]:rounded-none max-[759px]:border-x-0 max-[759px]:border-b-0 max-[759px]:px-4"
      data-testid="review-actions"
    >
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {decided && !leaving ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 font-semibold" role="status" data-testid="review-decided">
            {decided}
          </p>
          <Link href={nextHref} prefetch={false} className={button({ variant: "primary" })}>
            Next
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 min-[760px]:flex min-[760px]:items-center">
          {declines ? (
            <button ref={declineButton} type="button" className={secondary} disabled={busy} onClick={() => setMove(moves(candidate).decline)}>
              Decline…
            </button>
          ) : null}
          {notes ? (
            <button type="button" className={secondary} disabled={busy} onClick={() => setNoting(true)}>
              Add note
            </button>
          ) : null}
          <span className="hidden min-[760px]:block min-[760px]:flex-1" />
          <Link href={nextHref} prefetch={false} className={secondary} data-testid="review-skip">
            Skip for now
          </Link>
          {nextStage ? (
            <button type="button" className={button({ variant: "primary" })} disabled={busy} onClick={() => moveOn(nextStage)}>
              Move to {nextStage.name}
            </button>
          ) : null}
        </div>
      )}
      <ReasonDialog
        key={move ? "open" : "closed"}
        move={move}
        candidate={candidate}
        tell={tell}
        defaultChoice="batch"
        onMoved={() => {
          moved.current = true;
          setLeaving(true);
        }}
        onClose={() => {
          setMove(null);
          if (moved.current) router.push(nextHref);
          else declineButton.current?.focus();
        }}
      />
      <NoteDialog open={noting} onClose={() => setNoting(false)} applicationId={candidate.applicationId} people={people} />
    </div>
  );
}
