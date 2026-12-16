import Link from "next/link";
import type { NeedsYouGroup, NeedsYouRow, NeedsYouScreen } from "@/src/access/needs-you";
import type { RoleStatus } from "@/src/hiring/model";
import { formatChurchDate } from "../format";
import { NeedsYouChip, RoleStatusBadge } from "../roles/badges";

/**
 * Story 7.6 (E07-REQ-77..81): Needs you, grouped by role. Server markup only:
 * each row is a link, so it works on a phone with no script.
 */

/** E07-REQ-79: the action link of a row. */
export function actionHref(roleId: string, row: NeedsYouRow): string {
  const profile = `/roles/${roleId}/applications/${row.applicationId}`;
  switch (row.action.kind) {
    case "message":
      return `${profile}?open=message`;
    case "move":
      return `${profile}?open=move`;
    case "overview":
      return `${profile}?tab=overview`;
    case "batch":
      return `/roles/${roleId}/decisions`;
    default:
      return profile;
  }
}

/** Story 8.7 (E08-REQ-47, 48): the hires whose onboarding is not Ready, soonest start first. */
function OnboardingList({ rows }: { rows: NeedsYouScreen["onboarding"] }) {
  if (rows.length === 0) return null;
  return (
    <section className="rounded-md border border-alabaster bg-white" aria-labelledby="needs-onboarding" data-testid="needs-you-onboarding">
      <div className="border-b border-alabaster px-4 py-3">
        <h2 id="needs-onboarding" className="text-lg">
          Onboarding
        </h2>
      </div>
      <ul>
        {rows.map((o) => (
          <li key={o.applicationId} className="flex flex-col gap-2 border-b border-alabaster px-4 py-3 last:border-b-0 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="needs-you-onboarding-row">
            <div className="flex min-w-0 flex-col gap-1">
              <Link href={`/roles/${o.roleId}/applications/${o.applicationId}`} className="font-bold text-espresso underline-offset-4 hover:underline">
                {o.name}
              </Link>
              <span className="text-sm text-[#6d6a66]">
                {o.roleTitle} · {o.started ? "started" : "starts"} {formatChurchDate(o.startDate)}
              </span>
              <span className="flex flex-wrap items-center gap-1 text-sm">
                <span data-testid="needs-you-onboarding-due">{o.dueThisWeek === 0 ? "No tasks due this week" : o.dueThisWeek === 1 ? "1 task due this week" : `${o.dueThisWeek} tasks due this week`}</span>
                {o.mine > 0 ? <NeedsYouChip label="Onboarding task due" /> : null}
              </span>
            </div>
            <Link
              href={`/roles/${o.roleId}/applications/${o.applicationId}?tab=overview`}
              className="inline-flex min-h-11 items-center self-start rounded-md border border-charcoal bg-white px-3 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster"
              data-testid="needs-you-onboarding-action"
            >
              Open onboarding
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NeedsYouHome({ screen }: { screen: NeedsYouScreen }) {
  if (screen.groups.length === 0 && screen.onboarding.length > 0) {
    return (
      <div className="flex flex-col gap-6">
        <OnboardingList rows={screen.onboarding} />
      </div>
    );
  }
  if (screen.groups.length === 0) {
    return (
      <div className="flex flex-col gap-4" data-testid="needs-you-empty">
        <p className="rounded-lg border border-alabaster bg-white px-5 py-8 text-base font-semibold">Nothing needs you right now.</p>
        {screen.openRoles.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {screen.openRoles.map((r) => (
              <li key={r.id}>
                <Link href={`/roles/${r.id}`} className="font-semibold underline underline-offset-4">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {screen.groups.map((g) => (
        <Group key={g.roleId} group={g} />
      ))}
      <OnboardingList rows={screen.onboarding} />
    </div>
  );
}

function Group({ group: g }: { group: NeedsYouGroup }) {
  return (
    <section className="rounded-md border border-alabaster bg-white" data-testid="needs-you-group" aria-labelledby={`needs-${g.roleId}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-alabaster px-4 py-3">
        <h2 id={`needs-${g.roleId}`} className="text-lg">
          <Link href={`/roles/${g.roleId}`} className="underline-offset-4 hover:underline">
            {g.title}
          </Link>
        </h2>
        <RoleStatusBadge status={g.status as RoleStatus} />
        <span className="text-sm text-[#6d6a66]" data-testid="needs-you-count">
          {g.activeCount} active · {g.needCount} need you
        </span>
      </div>
      {g.notTold > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-testid="needs-you-row">
          <span className="font-semibold">{g.notTold} not told</span>
          <Link href={`/roles/${g.roleId}/decisions`} className="text-sm font-semibold underline underline-offset-4" data-testid="needs-you-action">
            Send decision messages
          </Link>
        </div>
      ) : (
        <ul>
          {g.rows.map((r) => (
            <li key={r.applicationId} className="flex flex-col gap-2 border-b border-alabaster px-4 py-3 last:border-b-0 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="needs-you-row">
              <div className="flex min-w-0 flex-col gap-1">
                <Link href={`/roles/${g.roleId}/applications/${r.applicationId}`} className="font-bold text-espresso underline-offset-4 hover:underline">
                  {r.name}
                </Link>
                <span className="flex flex-wrap gap-1">
                  {r.reasons.map((x) => (
                    <NeedsYouChip key={x.key} label={x.label} />
                  ))}
                </span>
              </div>
              <Link
                href={actionHref(g.roleId, r)}
                className="inline-flex min-h-11 items-center self-start rounded-md border border-charcoal bg-white px-3 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster"
                data-testid="needs-you-action"
              >
                {r.action.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
