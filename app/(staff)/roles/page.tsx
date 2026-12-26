import { publicHref } from "@/data/core/addresses";
import Link from "@/components/controls/link";
import { listMyMentions, type MentionItem } from "@/data/access/mentions";
import { listMyScorecardAsks, type ScorecardAsk } from "@/data/access/scorecards";
import { ScorecardsCard } from "../needs-you/scorecards-card";
import { MentionsCard } from "../needs-you/mentions-card";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listInterviewsThisWeek, listNotesToWrite } from "@/data/access/needs-you";
import { listRoles, type RoleListItem } from "@/data/access/roles";
import type { InterviewThisWeek } from "@/data/hiring/interviews-this-week";
import type { NoteToWrite } from "@/data/hiring/notes-to-write";
import { NO_CONTACT_DAYS } from "@/data/comms/model";
import type { RoleStatus } from "@/data/hiring/model";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { formatDay } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { FlagBadges, NO_CONTACT_CHIP, NOT_OPENED_CHIP, RoleStatusBadge } from "@/components/candidate/badges";
import { Card } from "@/components/display/card";
import { Bookmark, BriefcaseBusiness, ChartColumn, ChevronRight, ExternalLink } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { EmptyState } from "@/components/display/empty-state";
import { NewRoleButton } from "./new-role-dialog";
import { DeleteDraftButton, DraftDeletedNotice } from "./delete-draft";
import { SavedMessage } from "@/components/display/saved-message";
import { InterviewsWeekCard } from "../needs-you/interviews-week-card";

export const dynamic = "force-dynamic";

const GROUPS: { label: string; statuses: RoleStatus[] }[] = [
  { label: "Open", statuses: ["open"] },
  { label: "On hold", statuses: ["on_hold"] },
  { label: "Draft", statuses: ["draft"] },
];

/** The Roles list (E02-UX-01..05): roles grouped by status. Served at /roles and, for now, at / (Epic 7 story 1). */
export default async function RolesHomePage({ searchParams }: { searchParams?: Promise<{ deleted?: string | string[] }> }) {
  const deletedDraft = (await searchParams)?.deleted === "draft";
  const staff = await requireStaffSession();
  let roles: RoleListItem[];
  try {
    roles = await listRoles(actorFromSession(staff));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const manages = can(staff, "role.manage");
  // Story 7.18 (E07-REQ-92): an interviewer's own to-do list sits above the roles.
  let notes: NoteToWrite[] = [];
  // Story 14.4 (E14-REQ-30): and the interviews they are on this week.
  let interviews: InterviewThisWeek[] = [];
  // Epic 16 story 7: interviewers have no Needs you, so their mentions show here too.
  let mentions: MentionItem[] = [];
  let scorecards: ScorecardAsk[] = [];
  const now = new Date();
  if (!can(staff, "candidate.manage")) {
    try {
      const actor = actorFromSession(staff);
      [notes, interviews, mentions, scorecards] = await Promise.all([
        can(staff, "note.write_own") ? listNotesToWrite(actor, now) : Promise.resolve([] as NoteToWrite[]),
        listInterviewsThisWeek(actor, now),
        listMyMentions(actor),
        listMyScorecardAsks(actor, now),
      ]);
    } catch (error) {
      if (isAccessRefused(error)) return <Refused />;
      throw error;
    }
  }
  const ended = roles.filter((r) => r.status === "filled" || r.status === "closed");
  // The Flags column is there only when some role has a flag (one answer for every table, so columns line up).
  const flags = roles.some((r) => r.worksWithMinors);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Roles</h1>
        <div className="flex flex-wrap items-center gap-3">
          <a href={publicHref("/jobs")} target="_blank" rel="noopener" className={`${button({ variant: "secondary" })} max-[759px]:border-transparent max-[759px]:bg-transparent max-[759px]:px-2`}>
            <ExternalLink size={16} />
            <span>
              <span className="max-[759px]:sr-only">View job listings</span>
              <span aria-hidden="true" className="min-[760px]:hidden">
                Listings
              </span>
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
          </a>
          {manages && roles.length > 0 ? <NewRoleButton /> : null}
        </div>
      </div>

      {/* A phone has no sidebar, and the tab bar stays at four: these two sit here. */}
      {can(staff, "candidate.manage") ? (
        <nav aria-label="More pages" className="-mt-3 flex gap-2 min-[760px]:hidden">
          <Link href="/reports" className={`${button({ variant: "secondary" })} flex-1`}>
            <ChartColumn size={16} />
            Reports
          </Link>
          <Link href="/keep-in-mind" className={`${button({ variant: "secondary" })} flex-1`}>
            <Bookmark size={16} />
            Keep in mind
          </Link>
        </nav>
      ) : null}

      <MentionsCard rows={mentions} />
      <ScorecardsCard rows={scorecards} />

      <InterviewsWeekCard rows={interviews} now={now} />

      {notes.length > 0 ? (
        <Card title="Notes to write" count={notes.length} bodyClassName="p-0" data-testid="notes-to-write">
          <ul className="divide-y divide-divider">
            {notes.map((n) => (
              <li key={n.applicationId} data-testid="note-to-write">
                <Link
                  href={`/roles/${n.roleId}/applications/${n.applicationId}?open=note`}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-5 py-2 no-underline hover:bg-surface-subtle max-[759px]:px-4"
                >
                  <span className="font-semibold text-text">{n.name}</span>
                  <span className="text-sm text-text-muted">
                    {n.roleTitle} · {n.stageName}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {roles.length === 0 ? (
        <Card bodyClassName="p-0" data-testid="roles-empty">
          <EmptyState
            icon={<BriefcaseBusiness size={20} />}
            title="No roles yet"
            hint={manages ? "Create a role to start adding candidates." : "The hiring manager creates roles. You'll see them here."}
            action={manages ? <NewRoleButton /> : undefined}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {GROUPS.map((group) => {
            const rows = roles.filter((r) => group.statuses.includes(r.status));
            if (rows.length === 0) return null;
            return (
              <Card key={group.label} title={`${group.label} · ${rows.length}`} bodyClassName="p-0">
                <RoleTable rows={rows} manages={manages} flags={flags} />
              </Card>
            );
          })}
          {ended.length > 0 ? (
            <details className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
              <summary className="flex min-h-14 cursor-pointer items-center px-5 text-sm font-semibold text-text max-[759px]:px-4">Filled and closed · {ended.length}</summary>
              <div className="border-t border-divider">
                <RoleTable rows={ended} flags={flags} />
              </div>
            </details>
          ) : null}
        </div>
      )}
      <SavedMessage />
      {deletedDraft ? <DraftDeletedNotice /> : null}
    </section>
  );
}

function RoleTable({ rows, manages = false, flags }: { rows: RoleListItem[]; manages?: boolean; flags: boolean }) {
  return (
    <div className="overflow-x-auto">
      {/* Below 760px each role is one large row: title, then the counts (DESIGN.md "Phone rules"). */}
      <table className="w-full table-fixed text-left text-sm max-[759px]:block">
        <thead className="max-[759px]:sr-only">
          <tr className="border-b border-divider text-[13px] text-text-muted">
            {[
              { h: "Role", look: flags ? "w-[30%]" : "w-[36%]" },
              ...(flags ? [{ h: "Flags", look: "w-[18%] max-[759px]:hidden" }] : []),
              { h: "Candidates", look: flags ? "w-[40%]" : "w-[52%]" },
              { h: "Opened", look: "hidden w-[12%] sm:table-cell" },
            ].map(({ h, look }) => (
              <th key={h} scope="col" className={`px-5 py-2.5 font-semibold max-[759px]:px-4 ${look}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-divider max-[759px]:block">
          {rows.map((r) => (
            <tr key={r.id} className={`relative hover:bg-surface-subtle max-[759px]:flex max-[759px]:min-h-[76px] max-[759px]:flex-col max-[759px]:justify-center max-[759px]:gap-1 max-[759px]:py-3 max-[759px]:pl-4 ${manages && r.status === "draft" ? "max-[759px]:pr-14" : "max-[759px]:pr-11"}`} data-testid="role-row">
              <td className="px-5 py-3 max-[759px]:block max-[759px]:p-0">
                <Link
                  href={r.status === "draft" ? `/roles/${r.id}/setup` : `/roles/${r.id}`}
                  className="font-semibold text-text no-underline after:absolute after:inset-0 hover:underline max-[759px]:text-lg max-[759px]:leading-snug"
                >
                  {r.title}
                </Link>
                {r.status === "filled" || r.status === "closed" ? (
                  <span className="ml-2">
                    <RoleStatusBadge status={r.status} />
                  </span>
                ) : null}
                {manages && r.status === "draft" ? (
                  // Above the row's link overlay. It takes the chevron's place on a phone and sits in the empty "Opened" column from 760px.
                  <span className="absolute top-1/2 right-1 z-10 -translate-y-1/2 min-[760px]:right-3">
                    <DeleteDraftButton roleId={r.id} title={r.title} />
                  </span>
                ) : (
                  <ChevronRight size={20} className="absolute top-1/2 right-4 -translate-y-1/2 text-text-faint min-[760px]:hidden" />
                )}
              </td>
              {flags ? (
                <td className="px-5 py-3 max-[759px]:hidden">
                  <span className="flex flex-wrap gap-1">
                    <FlagBadges worksWithMinors={r.worksWithMinors} />
                  </span>
                </td>
              ) : null}
              <td className="px-5 py-3 tabular-nums max-[759px]:block max-[759px]:p-0" data-testid="role-row-count">
                {r.status === "draft" ? (
                  <span className="text-text-muted">Open the role to add candidates</span>
                ) : r.status === "filled" || r.status === "closed" ? (
                  `Emailed attachments: ${r.attachmentCount ?? 0}`
                ) : (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{r.activeCount} active</span>
                    {r.notOpenedCount > 0 ? (
                      <span className={NOT_OPENED_CHIP} data-testid="role-not-opened-count">
                        {r.notOpenedCount} not opened
                      </span>
                    ) : null}
                    {r.noContactCount > 0 ? (
                      <span className={NO_CONTACT_CHIP} data-testid="role-no-contact-count">
                        <span aria-hidden="true">⚠ </span>
                        {r.noContactCount} with no reply in {NO_CONTACT_DAYS}+ days
                      </span>
                    ) : null}
                    {r.stageCounts.length > 0 ? (
                      <ul aria-label="Active candidates by stage" className="flex basis-full flex-wrap gap-x-3 text-[13px] font-semibold text-text-muted" data-testid="role-stage-counts">
                        {r.stageCounts.map((st) => (
                          <li key={st.stageId} className="whitespace-nowrap">
                            {st.name} <b className="font-semibold text-text">{st.count}</b>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </span>
                )}
              </td>
              <td className="hidden px-5 py-3 tabular-nums text-text-muted max-[759px]:hidden sm:table-cell">{r.openedAt ? formatDay(r.openedAt) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
