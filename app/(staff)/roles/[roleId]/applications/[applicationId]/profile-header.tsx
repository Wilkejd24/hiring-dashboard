// The card at the top of the profile: name, rating, outcome, contact facts and the stage strip.

import type { ReactNode } from "react";
import Link from "@/components/controls/link";
import { Avatar } from "@/components/display/avatar";
import { Mail, Phone } from "@/components/icons/icons";
import type { ApplicationProfile } from "@/data/access/candidates";
import { formatPhone } from "@/data/core/phone";
import { latestStageEntry } from "@/data/hiring/history";
import { stageLabelText } from "@/data/hiring/setup-definition";
import { can } from "@/data/identity/permissions";
import { dayCount, formatChurchDate, formatDay, timeAgo } from "@/components/formatting/format";
import { NO_CONTACT_CHIP, OutcomeBadge, StageName } from "@/components/candidate/badges";
import type { ProfileData } from "./profile-reads";
import { RatingControl } from "./rating-control";
import { StageStrip } from "./stage-strip";

type Who = Parameters<typeof can>[0];

export function ProfileHeader({
  app,
  who,
  now,
  startDate,
  lastContact,
  noReplyInBand,
  children,
}: {
  app: ApplicationProfile;
  who: Who;
  now: Date;
  startDate: string | null;
  lastContact: ProfileData["lastContact"];
  noReplyInBand: boolean;
  /** The header's buttons and menu. */
  children: ReactNode;
}) {
  const rates = can(who, "rating.set");
  const stageText = stageLabelText(app.stage);
  // E02-UX-33: the ended header's actor is the newest history entry of that outcome.
  // Story 9.2 (E09-REQ-05, 06): who moved the candidate into this stage, and when.
  const stageSince = latestStageEntry(app.history);
  const decidedBy = app.outcome ? app.history.find((h) => h.kind === app!.outcome)?.actorName : null;
  return (
    <div className="relative rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-3" data-testid="profile-header">
      {/* One row from 760px: avatar, name and rating over one line of facts, actions on the right. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="self-start max-[759px]:hidden">
          <Avatar name={app.person.name} id={app.person.id} size={56} />
        </span>
        <span className="self-start min-[760px]:hidden">
          <Avatar name={app.person.name} id={app.person.id} size={40} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1 min-[760px]:min-w-80">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-[759px]:pr-12">
            <h1 className="min-w-0 break-words max-[759px]:text-xl!">{app.person.name}</h1>
            <RatingControl applicationId={app.id} rating={app.rating} canRate={rates && !app.archived} />
          </div>
          {app.outcome ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-muted">
              <span data-testid="profile-outcome">
                <OutcomeBadge outcome={app.outcome} detail={startDate ? `starts ${formatChurchDate(startDate)}` : undefined} />
              </span>
              <span data-testid="profile-decided">
                at {stageText}
                {app.decidedAt ? ` · ${formatDay(app.decidedAt)}` : ""}
                {decidedBy ? ` by ${decidedBy}` : ""}
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted max-[759px]:-ml-14 max-[759px]:mt-1 max-[759px]:gap-x-3" data-testid="profile-contact-line">
            {app.person.email ? (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Mail size={14} className="shrink-0 text-text-faint" />
                <span className="break-all">{app.person.email}</span>
              </span>
            ) : null}
            {app.person.phone ?? app.contactPhone ? (
              <span className="inline-flex items-center gap-1.5">
                <Phone size={14} className="shrink-0 text-text-faint" />
                {formatPhone((app.person.phone ?? app.contactPhone)!)}
              </span>
            ) : null}
            {/* A "No reply" that needs the manager is said in the band below instead. */}
            {lastContact && !noReplyInBand ? (
              <span data-testid="profile-last-contact">
                {lastContact.noContact ? (
                  <span className={NO_CONTACT_CHIP} data-testid="no-contact-flag">
                    <span aria-hidden="true">⚠ </span>No reply in {dayCount(lastContact.daysSinceContact)}
                  </span>
                ) : (
                  <>Last contact {formatChurchDate(lastContact.lastContactOn, now)}</>
                )}
              </span>
            ) : null}
          </div>
          {app.outcome && app.outcomeReason ? (
            <p className="mt-1 text-sm" data-testid="profile-outcome-reason">
              <span className="eyebrow">Reason</span> <q className="whitespace-pre-wrap break-words">{app.outcomeReason}</q>
            </p>
          ) : null}
          {app.keptInMind ? (
            <p className="text-sm" data-testid="profile-kept">
              <Link href="/keep-in-mind" className="font-semibold underline underline-offset-4">
                Kept in mind
              </Link>
              {app.keptInMind.note ? <span className="break-words"> · {app.keptInMind.note}</span> : null}
            </p>
          ) : null}
        </div>
        {/* Below 760px ⋯ More sits in the card's top corner and the other actions in the bottom bar. */}
        <div className="flex shrink-0 items-start gap-2 max-[759px]:absolute max-[759px]:top-3 max-[759px]:right-3">
          {children}
        </div>
      </div>
      <div className="mt-4 border-t border-divider pt-3 max-[759px]:mt-2 max-[759px]:pt-2">
        <StageStrip
          stages={app.roleStages}
          stage={app.stage}
          currentName={<StageName stage={app.stage} />}
          currentTestId={app.outcome ? undefined : "profile-stage"}
        />
        {!app.outcome && stageSince ? (
          <p className="mt-1 text-[13px] font-semibold text-text-muted max-[759px]:hidden" data-testid="stage-since">
            {stageSince.moved ? `moved by ${stageSince.by}, ${timeAgo(stageSince.at, now)}` : `since ${formatDay(stageSince.at, now)}`}
          </p>
        ) : null}
      </div>
    </div>
  );
}
