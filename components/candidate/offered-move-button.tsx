"use client";

// The button a recorded vote or a "Needs you" line shows, which opens the move it suggests.

import { useRef, useState } from "react";
import type { Stage } from "@/data/hiring/setup-definition";
import { openProfileDialog } from "./profile-dialogs";
import { secondaryButton } from "@/components/controls/styles";
import { moves, type Candidate, type Move } from "./move-wording";
import { ReasonDialog } from "./reason-dialog";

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
