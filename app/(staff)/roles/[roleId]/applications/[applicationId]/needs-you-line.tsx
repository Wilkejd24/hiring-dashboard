"use client";

import Link from "@/components/controls/link";
import { TriangleAlert } from "@/components/icons/icons";
import { ReasonChip } from "@/components/display/reason-chip";
import { link as linkLook } from "@/components/controls/styles";
import { NO_CONTACT_CHIP } from "@/components/candidate/badges";
import type { NeedsYouReason } from "@/data/access/needs-you";
import { OfferedMoveButton, type OfferedMove } from "@/components/candidate/offered-move-button";
import { type Candidate } from "@/components/candidate/move-wording";
import { openProfileDialog } from "@/components/candidate/profile-dialogs";
import { NoMessageButton } from "./no-message-button";

/** What to do about each reason, in a few words. */
const TODO: Record<NeedsYouReason["key"], string> = {
  new: "Rate them or add a note.",
  no_reply: "Send them an update.",
  step_returned: "Read what they sent.",
  vote_waiting: "Record the next step.",
  not_told: "Tell them the decision.",
  message_bounced: "Check the email address.",
  message_failed: "See what happened to it.",
  time_not_picked: "Offer times again.",
  times_dont_work: "Offer other times.",
  time_requested: "Confirm or offer another time.",
  message_held: "Check the held message.",
  new_reply: "Read their reply.",
};

/**
 * E07-REQ-32: the application's Needs-you reasons, one slim row each: the chip, what to do, and its one action.
 * The same rules as the role page (story 7.5); nothing here moves or sends by
 * itself: each action opens the dialog or page where the person decides.
 */
export function NeedsYouLine({
  reasons,
  declined,
  roleId,
  overviewHref,
  activityHref,
  candidate,
  canMessage,
  canSendDecisions,
  canNote,
  canEdit,
  noReplyDays,
  offer,
  offerReason,
}: {
  reasons: NeedsYouReason[];
  /** Declined only: they can be chosen to be sent nothing. */
  declined: boolean;
  roleId: string;
  /** The Overview tab's address with the list order carried (story 20). */
  overviewHref: string;
  activityHref: string;
  candidate: Candidate;
  canMessage: boolean;
  canSendDecisions: boolean;
  canNote: boolean;
  canEdit: boolean;
  /** "15 days", when the candidate has had no reply that long: said here, not in the header too. */
  noReplyDays: string | null;
  /** The move a waiting vote offers (null when the user can't move or there is none). */
  offer: OfferedMove | null;
  offerReason: string;
}) {
  if (reasons.length === 0) return null;
  const action = `text-sm ${linkLook} inline-flex min-h-8 items-center max-[759px]:min-h-11`;
  return (
    <div className="flex items-start gap-2.5 rounded-(--radius-lg) border border-callout-border bg-callout-bg px-4 py-2 max-[759px]:px-3">
      <TriangleAlert size={16} className="mt-2 shrink-0 text-brand max-[759px]:mt-3.5" />
      <ul className="m-0 flex min-w-0 flex-1 list-none flex-col p-0" data-testid="needs-you-line" aria-label="Needs you">
        {reasons.map((r) => (
          <li key={r.key} className="flex min-h-8 flex-wrap items-center gap-x-3 text-sm max-[759px]:min-h-11" data-testid="needs-you-reason">
            {r.key === "no_reply" && noReplyDays ? (
              <span data-testid="profile-last-contact">
                <span className={NO_CONTACT_CHIP} data-testid="no-contact-flag">
                  <span aria-hidden="true">⚠ </span>No reply in {noReplyDays}
                </span>
              </span>
            ) : (
              <ReasonChip label={r.label} />
            )}
            <span>{TODO[r.key]}</span>
            {r.key === "new" && canNote ? (
              <button type="button" className={action} onClick={() => openProfileDialog("note")}>
                Add a note
              </button>
            ) : null}
            {r.key === "message_bounced" && canEdit ? (
              <button type="button" className={action} onClick={() => openProfileDialog("edit")}>
                Edit email
              </button>
            ) : null}
            {r.key === "time_requested" || r.key === "time_not_picked" || r.key === "times_dont_work" ? (
              <Link href={overviewHref} scroll={false} className={action}>
                See the interview
              </Link>
            ) : null}
            {r.action === "message" && canMessage ? (
              <button type="button" className={action} onClick={() => openProfileDialog("message")}>
                Message
              </button>
            ) : null}
            {r.action === "activity" ? (
              <Link href={activityHref} scroll={false} className={action}>
                See the messages
              </Link>
            ) : null}
            {r.action === "overview" ? (
              <Link href={overviewHref} scroll={false} className={action}>
                See on Overview
              </Link>
            ) : null}
            {r.action === "move" && offer ? <OfferedMoveButton candidate={candidate} offer={offer} reason={offerReason} /> : null}
            {r.action === "batch" && canSendDecisions ? (
              <Link href={`/roles/${roleId}/decisions`} className={action}>
                Send decision messages
              </Link>
            ) : null}
            {r.action === "batch" && canSendDecisions && declined ? <NoMessageButton applicationId={candidate.applicationId} hasEmail={!candidate.noEmail} className={action} /> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
