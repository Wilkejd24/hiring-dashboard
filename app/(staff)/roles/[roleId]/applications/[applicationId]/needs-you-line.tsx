"use client";

import Link from "@/app/ui/link";
import { Callout } from "@/app/ui/callout";
import { Chip } from "@/app/ui/chip";
import { link as linkLook } from "@/app/ui/styles";
import type { NeedsYouReason } from "@/src/access/needs-you";
import { OfferedMoveButton, type Candidate, type OfferedMove } from "./move-menu";
import { openProfileDialog } from "./profile-dialogs";

/**
 * E07-REQ-32: the application's Needs-you reasons, each with its one action.
 * The same rules as the role page (story 7.5); nothing here moves or sends by
 * itself: each action opens the dialog or page where the person decides.
 */
export function NeedsYouLine({
  reasons,
  roleId,
  overviewHref,
  activityHref,
  candidate,
  canMessage,
  canSendDecisions,
  offer,
  offerReason,
}: {
  reasons: NeedsYouReason[];
  roleId: string;
  /** The Overview tab's address with the list order carried (story 20). */
  overviewHref: string;
  activityHref: string;
  candidate: Candidate;
  canMessage: boolean;
  canSendDecisions: boolean;
  /** The move a waiting vote offers (null when the user can't move or there is none). */
  offer: OfferedMove | null;
  offerReason: string;
}) {
  if (reasons.length === 0) return null;
  const link = `text-sm ${linkLook}`;
  return (
    <Callout title="Needs you">
      <ul className="m-0 flex list-none flex-col gap-2 p-0 max-[759px]:-my-1 max-[759px]:gap-0" data-testid="needs-you-line" aria-label="Needs you">
        {reasons.map((r) => (
          // On a phone: one row each, the chip on the left and its action as text on the right.
          <li
            key={r.key}
            className="flex flex-wrap items-center gap-2 max-[759px]:min-h-11 max-[759px]:flex-nowrap max-[759px]:justify-between max-[759px]:gap-3 max-[759px]:[&>a]:inline-flex max-[759px]:[&>a]:min-h-11 max-[759px]:[&>a]:items-center max-[759px]:[&>a]:text-right max-[759px]:[&>button]:min-h-11 max-[759px]:[&>button]:border-transparent max-[759px]:[&>button]:bg-transparent max-[759px]:[&>button]:px-0 max-[759px]:[&>button]:text-right max-[759px]:[&>button]:leading-snug max-[759px]:[&>button]:whitespace-normal max-[759px]:[&>button]:text-accent"
            data-testid="needs-you-reason"
          >
            <Chip variant="accent">{r.label}</Chip>
            {r.action === "message" && canMessage ? (
              <button type="button" className={link} onClick={() => openProfileDialog("message")}>
                Message
              </button>
            ) : null}
            {r.action === "activity" ? (
              <Link href={activityHref} scroll={false} className={link}>
                See the messages
              </Link>
            ) : null}
            {r.action === "overview" ? (
              <Link href={overviewHref} scroll={false} className={link}>
                See on Overview
              </Link>
            ) : null}
            {r.action === "move" && offer ? <OfferedMoveButton candidate={candidate} offer={offer} reason={offerReason} /> : null}
            {r.action === "batch" && canSendDecisions ? (
              <Link href={`/roles/${roleId}/decisions`} className={link}>
                Send decision messages
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </Callout>
  );
}
