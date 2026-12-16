"use client";

import Link from "next/link";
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
      <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="needs-you-line" aria-label="Needs you">
        {reasons.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-2" data-testid="needs-you-reason">
            <Chip variant="accent">{r.label}</Chip>
            {r.action === "message" && canMessage ? (
              <button type="button" className={link} onClick={() => openProfileDialog("message")}>
                Message
              </button>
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
