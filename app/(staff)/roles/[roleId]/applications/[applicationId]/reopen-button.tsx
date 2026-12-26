"use client";

// The Reopen… button of an ended application, with its reason dialog.

import { useRef, useState } from "react";
import { secondaryButton } from "@/components/controls/styles";
import { moves, type Candidate, type Move } from "@/components/candidate/move-wording";
import { ReasonDialog } from "@/components/candidate/reason-dialog";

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
