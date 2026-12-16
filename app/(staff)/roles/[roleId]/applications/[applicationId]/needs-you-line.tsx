"use client";

import Link from "next/link";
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
  const link = "text-sm font-semibold underline underline-offset-4";
  return (
    <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0" data-testid="needs-you-line" aria-label="Needs you">
      {reasons.map((r) => (
        <li key={r.key} className="flex flex-wrap items-center gap-2" data-testid="needs-you-reason">
          <span className="rounded-full border border-[#a88f5c] bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] px-2.5 py-0.5 text-xs font-semibold text-charcoal">{r.label}</span>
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
  );
}
