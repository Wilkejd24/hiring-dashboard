// Works out what this user may do from the profile header, and the panels its menu opens.

import Link from "@/components/controls/link";
import type { ApplicationProfile } from "@/data/access/candidates";
import { stageLabelText } from "@/data/hiring/setup-definition";
import { can } from "@/data/identity/permissions";
import { formatDay, formatMonthYear } from "@/components/formatting/format";
import { OutcomeBadge } from "@/components/candidate/badges";
import type { Candidate } from "@/components/candidate/move-wording";
import { ProfileActions } from "./profile-actions";
import type { ProfileData } from "./profile-reads";
import { RecordsCard } from "./records-card";

type Who = Parameters<typeof can>[0];

export function ProfileHeaderActions({
  app,
  who,
  candidate,
  sends,
  manages,
  moves,
  canReopen,
  wanted,
  startDate,
  templates,
  decisionTold,
  noMessage,
}: {
  app: ApplicationProfile;
  who: Who;
  candidate: Candidate;
  sends: boolean;
  manages: boolean;
  moves: boolean;
  canReopen: boolean;
  /** The dialog the address asks for, before the permission check. */
  wanted: string | undefined;
  startDate: string | null;
  templates: ProfileData["templates"];
  decisionTold: boolean;
  noMessage: boolean;
}) {
  const archives = can(who, "candidate.archive");
  const initialOpen =
    wanted === "message" && sends && app.person.email
      ? "message"
      : wanted === "note" && can(who, "note.write_own") && !app.archived
        ? "note"
        : wanted === "move" && moves && !app.outcome
          ? "move"
          : wanted === "edit" && manages && !app.archived
            ? "edit"
            : null;
  const details = {
    applicationId: app.id,
    name: app.person.name,
    email: app.person.email ?? "",
    phone: app.person.phone ?? "",
    source: app.source ?? "",
  };
  return (
    <ProfileActions
      mentionable={app.mentionable}
      applicationId={app.id}
      roleId={app.role.id}
      personId={app.person.id}
      name={app.person.name}
      candidate={candidate}
      applicationCount={app.otherApplications.length + 1}
      can={{
        move: moves && !app.outcome,
        reopen: canReopen,
        message: sends,
        note: can(who, "note.write_own") && !app.archived,
        edit: manages && !app.archived,
        records: can(who, "record.manage"),
        links: can(who, "share_link.manage"),
        archive: archives && !app.archived,
        delete: can(who, "candidate.delete"),
        startDate: can(who, "onboarding.manage") && !app.archived && app.outcome === "hired",
        interview: sends && !app.outcome,
        reuse: manages && !app.archived,
      }}
      kept={app.keptInMind}
      startDate={startDate}
      email={app.person.email}
      templates={templates}
      told={decisionTold}
      noMessage={noMessage}
      stages={app.roleStages}
      currentStageId={app.stage.stageId}
      details={details}
      addedLine={`Added ${formatDay(app.createdAt)}`}
      recordsPanel={
        can(who, "record.manage") ? <RecordsCard
          records={app.records}
          person={{ id: app.person.id, name: app.person.name }}
          roleId={app.role.id}
          canManage={!app.archived}
        /> : null
      }
      linksPanel={
        app.shareLinkLabels.length > 0 && can(who, "share_link.manage") ? (
          <ul className="flex flex-col gap-1.5 text-base" data-testid="profile-share-links">
            {app.shareLinkLabels.map((label, i) => (
              <li key={i} data-testid="profile-share-link">
                {label}
              </li>
            ))}
          </ul>
        ) : null
      }
      otherPanel={
        app.otherApplications.length > 0 ? (
          <div data-testid="other-applications-list">
            <ul>
              {app.otherApplications.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster py-2 last:border-b-0">
                  <Link href={`/roles/${o.roleId}/applications/${o.id}`} className="font-semibold text-espresso underline underline-offset-4">
                    {o.roleTitle}
                  </Link>
                  <span className="flex items-center gap-2">
                    {o.outcome ? <OutcomeBadge outcome={o.outcome} /> : <span className="text-sm">{stageLabelText(o.stage)}</span>}
                    <span className="text-sm text-text-muted">{formatMonthYear(o.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-text-muted">Details and contact info are shared. Notes, documents and history belong to each application.</p>
          </div>
        ) : null
      }
      initialOpen={initialOpen}
    />
  );
}
