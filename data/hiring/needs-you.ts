import type { ApplicationOutcome, ApplicationRating } from "./model";
import type { CurrentVotes } from "./vote-model";

/**
 * Needs you (story 7.5, E07-REQ-59..68): one read-only rule set that says which
 * open or just-decided applications need the hiring manager, and why. The rules
 * are pure (`needsYouReasons`); `needsYouFactsTx` reads the facts they use.
 * Nothing here writes, and the rating is never used to order or choose rows
 * (E07-REQ-66): it is read only to say whether one has been given.
 */

export const needsYouKeys = ["new", "no_reply", "step_returned", "vote_waiting", "not_told", "message_bounced", "message_failed", "time_not_picked", "times_dont_work", "time_requested", "message_held", "new_reply"] as const;
export type NeedsYouKey = (typeof needsYouKeys)[number];

/** Where a reason's one action leads (story 6 turns these into links). */
export type NeedsYouAction = "profile" | "activity" | "message" | "overview" | "move" | "batch";

export type NeedsYouReason = { key: NeedsYouKey; label: string; action: NeedsYouAction };

export const NEEDS_YOU: Record<NeedsYouKey, { label: string; action: NeedsYouAction }> = {
  new: { label: "New", action: "profile" },
  no_reply: { label: "No reply", action: "message" },
  step_returned: { label: "Step returned", action: "overview" },
  vote_waiting: { label: "Next step waiting", action: "move" },
  not_told: { label: "Not told", action: "batch" },
  // Story 9.5 (E09-REQ-21): the profile shows "Bounced: check the address" on the message.
  message_bounced: { label: "Message bounced", action: "profile" },
  // A message that failed or never finished sending; `data/comms/failed.ts` says when it clears.
  message_failed: { label: "Message failed", action: "activity" },
  // Epic 14, story 14.5 (E14-REQ-45): times were offered and the candidate has not picked, or said none work.
  time_not_picked: { label: "Time not picked", action: "profile" },
  times_dont_work: { label: "Times don't work", action: "profile" },
  // A candidate asked for a time; nothing is booked until staff confirm (the hiring manager checks every calendar by hand).
  time_requested: { label: "Confirm interview time", action: "profile" },
  // Epic 16: a send-later message the dashboard held back; a candidate's emailed reply nobody has opened.
  message_held: { label: "Message held", action: "activity" },
  new_reply: { label: "New reply", action: "activity" },
};

/** The stage a Recommended committee vote offers to move to (E03-REQ-47), matched by name. */
export const OFFERED_STAGE_NAME = "consistory vote";

/** What the rules read about one application. */
export type NeedsYouFacts = {
  outcome: ApplicationOutcome | null;
  /** The application's position in the role's current stages, 0 first; -1 when the role no longer has its stage. */
  stageIndex: number;
  stageCount: number;
  /** Position of the offered stage (Consistory vote) in the role's current stages, or -1 when it has none. */
  offeredIndex: number;
  rating: ApplicationRating | null;
  hasNote: boolean;
  /** The 14-day no-contact flag (E05-REQ-26). */
  noContact: boolean;
  /** When a candidate step was last completed. */
  lastStepCompletedAt: Date | null;
  /** The newest history entry by a staff user, or the application's creation when there is none. */
  lastStaffActionAt: Date;
  votes: CurrentVotes | undefined;
  /** E05-REQ-32: a decision message is still owed. */
  notTold: boolean;
  /** Story 9.5 (E09-REQ-21): the newest message sent to the candidate bounced. */
  bounced?: boolean;
  /** A message failed, or never finished sending, and still matters (`data/comms/failed.ts`). */
  messageFailed?: boolean;
  /** Story 14.5 (E14-REQ-45): an Offered interview nobody picked within 2 business days (and no "none work" answer). */
  timeNotPicked?: boolean;
  /** Story 14.5 (E14-REQ-45): an Offered interview the candidate said none of the times work for. */
  timesDontWork?: boolean;
  /** Story 14.5: a candidate requested a time and staff have not confirmed it. */
  timeRequested?: boolean;
  /** Epic 16, story 9: a send-later message was held back and not cancelled, rescheduled or sent since. */
  messageHeld?: boolean;
  /** Epic 16, story 3: a candidate's reply nobody has opened. */
  newReply?: boolean;
};

/** E07-REQ-59..65: the application's reasons, in a fixed order. Archived applications are never passed in (E07-REQ-65). */
export function needsYouReasons(f: NeedsYouFacts): NeedsYouReason[] {
  const keys: NeedsYouKey[] = [];
  const open = f.outcome === null;
  if (open && f.stageIndex === 0 && f.rating === null && !f.hasNote) keys.push("new");
  if (open && f.noContact) keys.push("no_reply");
  if (open && f.lastStepCompletedAt && f.lastStepCompletedAt.getTime() > f.lastStaffActionAt.getTime()) keys.push("step_returned");
  if (open) {
    const recommendedBeforeOffer =
      f.votes?.committee?.outcome === "recommended" && !f.votes.consistory && f.offeredIndex >= 0 && f.stageIndex >= 0 && f.stageIndex < f.offeredIndex;
    const approvedNoOutcome = f.votes?.consistory?.outcome === "approved";
    if (recommendedBeforeOffer || approvedNoOutcome) keys.push("vote_waiting");
  }
  if (f.notTold) keys.push("not_told");
  if (open && f.bounced) keys.push("message_bounced");
  // Shown whatever the outcome, like a held message: most decision messages are sent after one.
  if (f.messageFailed) keys.push("message_failed");
  if (open && f.timeRequested) keys.push("time_requested");
  if (open && f.timeNotPicked) keys.push("time_not_picked");
  if (open && f.timesDontWork) keys.push("times_dont_work");
  // Shown whatever the outcome: a held decision message and a reply after a decision still need a person.
  if (f.messageHeld) keys.push("message_held");
  if (f.newReply) keys.push("new_reply");
  return keys.map((key) => ({ key, ...NEEDS_YOU[key] }));
}
