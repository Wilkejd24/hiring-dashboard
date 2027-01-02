// What each kind of move is called: the dialog title, the question it asks, its button and its saved notice.

import type { MoveKind } from "@/app/(staff)/roles/move-actions";
import type { Stage } from "@/data/hiring/setup-definition";

/** `noEmail`: known to have no email address (the Decline dialog then asks about the reminder only). */
export type Candidate = { applicationId: string; name: string; firstName: string; stageText: string; noEmail?: boolean };

/** E02-UX-68: one reason dialog for every move. */
export type Move = { kind: MoveKind; stageId?: string; fromStageId?: string; title: string; placeholder: string; verb: string; done: string; optionalReason?: boolean };

export function moves(c: Candidate) {
  const first = c.firstName;
  return {
    // Story 14 (E07-REQ-56): a move to a later stage of the role needs no reason.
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
