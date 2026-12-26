import { can, type Who } from "@/data/identity/permissions";
import type { ApplicationOutcome } from "./model";

/**
 * Story 17.3: what the ⋯ menu on a list row or board card offers, by the same
 * rules as the candidate page. The server checks each action again.
 */

export const rowActionKeys = ["message", "note", "interview", "move", "resume", "decline", "remove"] as const;
export type RowActionKey = (typeof rowActionKeys)[number];

export type RowFacts = {
  /** The person, or as an invitation lets them be (`asInvited`). */
  who: Who;
  archived: boolean;
  outcome: ApplicationOutcome | null;
  hasEmail: boolean;
  hasResume: boolean;
};

export function rowActions(f: RowFacts): RowActionKey[] {
  const live = !f.archived;
  const active = live && f.outcome === null;
  const sends = live && can(f.who, "message.send");
  const moves = active && can(f.who, "application.move");
  const allowed: Record<RowActionKey, boolean> = {
    message: sends && f.hasEmail,
    note: live && can(f.who, "note.write_own"),
    interview: sends && f.outcome === null,
    move: moves,
    resume: f.hasResume && can(f.who, "candidate.view"),
    decline: moves,
    // Without archiving there is nothing to choose between: Decline… is already in the menu.
    remove: live && can(f.who, "candidate.archive"),
  };
  return rowActionKeys.filter((k) => allowed[k]);
}
