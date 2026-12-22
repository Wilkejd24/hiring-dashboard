import Link from "@/app/ui/link";
import type { NeedsYouGroup, NeedsYouRow, NeedsYouScreen } from "@/src/access/needs-you";
import type { RoleStatus } from "@/src/hiring/model";
import { Avatar } from "@/app/ui/avatar";
import { Card } from "@/app/ui/card";
import { ChevronRight, Inbox } from "@/app/ui/icons";
import { EmptyState } from "@/app/ui/empty-state";
import { StatTile } from "@/app/ui/stat-tile";
import { reasonVariant } from "@/app/ui/reason-chip";
import { button, link } from "@/app/ui/styles";
import { formatChurchDate } from "../format";
import { NeedsYouChip, RoleStatusBadge } from "../roles/badges";
import type { InterviewAlerts } from "@/src/access/interview-alerts";
import type { InterviewThisWeek } from "@/src/hiring/needs-you";
import { hasInterviewAlerts, InterviewAlertsCard } from "./interview-alerts-card";
import { interviewDayLabel, InterviewsToday, InterviewsWeekCard } from "./interviews-week-card";
import type { MentionItem } from "@/src/access/mentions";
import { MentionsCard } from "./mentions-card";
import type { ScorecardAsk } from "@/src/access/scorecards";
import { ScorecardsCard } from "./scorecards-card";

/**
 * Story 7.6 (E07-REQ-77..81): Needs you, grouped by role. Server markup only:
 * each row is a link, so it works on a phone with no script.
 * Story 10.3: the Direction A look (stat tiles, role cards, linked rows).
 */

/** E07-REQ-79: the action link of a row. */
export function actionHref(roleId: string, row: NeedsYouRow): string {
  const profile = `/roles/${roleId}/applications/${row.applicationId}`;
  switch (row.action.kind) {
    case "message":
      return `${profile}?open=message`;
    case "move":
      return `${profile}?open=move`;
    case "activity":
      return `${profile}?tab=activity`;
    case "overview":
      return `${profile}?tab=overview`;
    case "batch":
      return `/roles/${roleId}/decisions`;
    default:
      return profile;
  }
}

/** Story 10.3 (E10-REQ-0302): the four tile counts, each the sum of that reason's chips across the roles, with the first role that has one. */
export function tileCounts(groups: NeedsYouGroup[]) {
  const kinds = [
    { key: "new", label: "to review", chip: "New", variant: reasonVariant("New") },
    { key: "no_reply", label: "in 14+ days", chip: "No reply", variant: reasonVariant("No reply") },
    { key: "vote_waiting", label: "waiting", chip: "Next step", variant: reasonVariant("Next step waiting") },
    { key: "not_told", label: "of decision", chip: "Not told", variant: reasonVariant("Not told") },
  ] as const;
  return kinds.map((k) => {
    let count = 0;
    let firstRole: NeedsYouGroup | null = null;
    for (const g of groups) {
      const n = g.rows.filter((r) => r.reasons.some((x) => x.key === k.key)).length + (k.key === "not_told" ? g.notTold : 0);
      count += n;
      if (n > 0 && !firstRole) firstRole = g;
    }
    const href = firstRole ? (k.key === "not_told" && firstRole.rows.length === 0 ? `/roles/${firstRole.roleId}/decisions` : `/roles/${firstRole.roleId}?chip=needs-you`) : undefined;
    return { ...k, count, href };
  });
}

/** Story 8.7 (E08-REQ-47, 48): the hires whose onboarding is not Ready, soonest start first. */
function OnboardingList({ rows }: { rows: NeedsYouScreen["onboarding"] }) {
  if (rows.length === 0) return null;
  return (
    <Card title="Onboarding" count={rows.length} bodyClassName="p-0" data-testid="needs-you-onboarding">
      <ul className="divide-y divide-divider">
        {rows.map((o) => (
          <li key={o.applicationId} className="flex flex-col gap-2 px-5 py-3 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="needs-you-onboarding-row">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={o.name} id={o.applicationId} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/roles/${o.roleId}/applications/${o.applicationId}`} className="font-semibold text-text no-underline hover:underline">
                  {o.name}
                </Link>
                <span className="text-[13px] text-text-muted">
                  {o.roleTitle} · {o.started ? "started" : "starts"} {formatChurchDate(o.startDate)}
                </span>
                <span className="flex flex-wrap items-center gap-1 text-[13px]">
                  <span data-testid="needs-you-onboarding-due">{o.dueThisWeek === 0 ? "No tasks due this week" : o.dueThisWeek === 1 ? "1 task due this week" : `${o.dueThisWeek} tasks due this week`}</span>
                  {o.mine > 0 ? <NeedsYouChip label="Onboarding task due" /> : null}
                </span>
              </div>
            </div>
            <Link href={`/roles/${o.roleId}/applications/${o.applicationId}?tab=overview`} className={`${button({ variant: "secondary", size: "sm" })} self-start`} data-testid="needs-you-onboarding-action">
              Open onboarding
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Story 13.4 (E13-REQ-35): job posts to take down or ending soon. Only when there are some; not part of the count. */
function JobPostsList({ rows }: { rows: NeedsYouScreen["jobPosts"] }) {
  if (rows.length === 0) return null;
  return (
    <Card title="Job posts" count={rows.length} bodyClassName="p-0" data-testid="needs-you-job-posts">
      <ul className="divide-y divide-divider">
        {rows.map((p) => (
          <li key={p.postId} className="flex flex-col gap-2 px-5 py-3 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="needs-you-job-post">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold">{p.roleTitle}</span>
              <span className="text-[13px] text-text-muted">
                {p.boardName} · {p.kind === "take_down" ? <b className="text-danger-text">Take down</b> : `Ends ${formatChurchDate(p.endsOn!)}`}
              </span>
            </div>
            <Link href={`/roles/${p.roleId}/boards`} className={`${button({ variant: "secondary", size: "sm" })} self-start`} data-testid="needs-you-job-post-action">
              Open boards<span className="sr-only"> for {p.roleTitle}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const NO_ALERTS: InterviewAlerts = { reconnectNeeded: false, changes: [] };

/** Epic 16, story 3: mail that was not passed on is said out loud, never just dropped. */
function NotForwardedNotice({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Card data-testid="needs-you-not-forwarded">
      <p className="text-sm">
        <b>
          {count === 1 ? "1 email" : `${count} emails`} to the dashboard&apos;s address {count === 1 ? "was" : "were"} not forwarded
        </b>{" "}
        in the last 7 days, because a daily limit was reached or something went wrong. The email service keeps{" "}
        {count === 1 ? "it" : "them"} for 30 days: in Resend, open Emails, then Receiving.
      </p>
    </Card>
  );
}

/**
 * People first, then the week's interviews, then housekeeping (calendar notices, job posts) as slim rows.
 * An interview today also leads the page as a slim strip, and is not listed again below.
 */
export function NeedsYouHome({ screen, interviews = [], alerts = NO_ALERTS, mentions = [], scorecards = [], now = new Date() }: { screen: NeedsYouScreen; interviews?: InterviewThisWeek[]; alerts?: InterviewAlerts; mentions?: MentionItem[]; scorecards?: ScorecardAsk[]; now?: Date }) {
  const today = interviews.filter((i) => interviewDayLabel(i.startsAt, now) === "Today");
  const later = interviews.filter((i) => !today.includes(i));
  const hasOther =
    mentions.length > 0 || scorecards.length > 0 || screen.notForwarded > 0 || interviews.length > 0 || screen.onboarding.length > 0 || screen.jobPosts.length > 0 || hasInterviewAlerts(alerts);
  if (screen.groups.length === 0 && !hasOther) {
    return (
      <div className="flex flex-col gap-4" data-testid="needs-you-empty">
        <Card bodyClassName="p-0">
          <EmptyState icon={<Inbox size={20} />} title="Nothing needs you right now." />
        </Card>
        {screen.openRoles.length > 0 ? (
          <ul className="flex flex-col gap-1.5 text-sm">
            {screen.openRoles.map((r) => (
              <li key={r.id}>
                <Link href={`/roles/${r.id}`} className={link}>
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  const tiles = tileCounts(screen.groups).filter((t) => t.count > 0);
  return (
    <div className="flex flex-col gap-6">
      <InterviewsToday rows={today} now={now} />
      <MentionsCard rows={mentions} />
      <ScorecardsCard rows={scorecards} />
      {tiles.length > 0 ? (
        <div className="grid grid-cols-4 gap-3 max-[759px]:grid-cols-2 max-[759px]:gap-2.5" data-testid="needs-you-tiles">
          {tiles.map((t) => (
            <StatTile key={t.key} value={t.count} chip={t.chip} chipVariant={t.variant} label={t.label} href={t.href} data-testid={`needs-you-tile-${t.key}`} />
          ))}
        </div>
      ) : null}
      {screen.groups.map((g) => (
        <Group key={g.roleId} group={g} />
      ))}
      <OnboardingList rows={screen.onboarding} />
      <InterviewsWeekCard rows={later} now={now} />
      <InterviewAlertsCard alerts={alerts} />
      <NotForwardedNotice count={screen.notForwarded} />
      <JobPostsList rows={screen.jobPosts} />
    </div>
  );
}

function Group({ group: g }: { group: NeedsYouGroup }) {
  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* On a phone the name is large and its link covers the whole header. */}
          <Link href={`/roles/${g.roleId}`} className="text-text no-underline hover:underline max-[759px]:text-lg max-[759px]:leading-snug max-[759px]:after:absolute max-[759px]:after:inset-0">
            {g.title}
          </Link>
          <RoleStatusBadge status={g.status as RoleStatus} />
          <span className="text-[13px] font-normal text-text-muted max-[759px]:basis-full max-[759px]:text-sm" data-testid="needs-you-count">
            {g.activeCount} active · {g.needCount} need you
          </span>
        </span>
      }
      actions={
        <Link href={`/roles/${g.roleId}`} className={`${link} inline-flex items-center gap-0.5 text-[13px]`}>
          <span className="max-[759px]:sr-only">View role</span>
          <ChevronRight size={14} className="max-[759px]:size-5" />
        </Link>
      }
      headerClassName="max-[759px]:relative max-[759px]:min-h-[76px]"
      bodyClassName="p-0"
      data-testid="needs-you-group"
    >
      {g.notTold > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 max-[759px]:px-4" data-testid="needs-you-row">
          <span className="font-semibold">{g.notTold} not told</span>
          <Link href={`/roles/${g.roleId}/decisions`} className={button({ variant: "secondary", size: "sm" })} data-testid="needs-you-action">
            Send decision messages
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-divider">
          {g.rows.map((r) => (
            <Row key={r.applicationId} roleId={g.roleId} row={r} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The whole row opens the profile (the name link stretches over it); the row's one action sits above it. */
function Row({ roleId, row: r }: { roleId: string; row: NeedsYouRow }) {
  const profileOnly = r.action.kind === "profile";
  return (
    <li className="relative flex items-center gap-3 px-5 py-3 hover:bg-surface-subtle max-[759px]:px-4" data-testid="needs-you-row">
      <Avatar name={r.name} id={r.applicationId} />
      <div className="flex min-w-0 flex-1 flex-col gap-1 min-[760px]:flex-row min-[760px]:items-center min-[760px]:gap-3">
        <Link href={`/roles/${roleId}/applications/${r.applicationId}`} className="font-semibold text-text no-underline after:absolute after:inset-0 hover:underline">
          {r.name}
        </Link>
        <span className="flex flex-wrap gap-1">
          {r.reasons.map((x) => (
            <NeedsYouChip key={x.key} label={x.label} />
          ))}
        </span>
      </div>
      {profileOnly ? (
        // The row link already opens the profile; this stays the "Open profile" link for its name and test id.
        <Link href={actionHref(roleId, r)} className="relative z-10 inline-flex size-9 items-center justify-center rounded-(--radius) text-text-muted no-underline hover:bg-surface-sunken max-[759px]:size-11" data-testid="needs-you-action">
          <span className="sr-only">{r.action.label}</span>
          <ChevronRight size={16} />
        </Link>
      ) : (
        <>
          <Link href={actionHref(roleId, r)} className={`${button({ variant: "secondary", size: "sm" })} relative z-10 shrink-0 max-[759px]:max-w-28 max-[759px]:border-transparent max-[759px]:bg-transparent max-[759px]:px-0 max-[759px]:text-right max-[759px]:leading-snug max-[759px]:whitespace-normal max-[759px]:text-accent`} data-testid="needs-you-action">
            {r.action.label}
          </Link>
          <ChevronRight size={16} className="shrink-0 text-text-faint max-[759px]:hidden" />
        </>
      )}
    </li>
  );
}
