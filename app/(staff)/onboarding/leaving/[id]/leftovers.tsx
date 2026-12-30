"use client";

// Story 26.7: what the portal still lists for the person, under its step, each with what the leaving step offers.

import Link from "@/components/controls/link";
import { link } from "@/components/controls/styles";
import { formatDayTime } from "@/components/formatting/format";
import { TurnOffLink } from "@/components/receipts/leaving-forms";
import type { OffboardingPage } from "@/data/access/offboarding";

const row = "flex flex-wrap items-center justify-between gap-2 px-3 py-2";
const act = `${link} inline-flex min-h-11 items-center text-sm`;

function Line({ name, what, children }: { name: string; what: string; children?: React.ReactNode }) {
  return (
    <li className={row} data-testid="offboarding-left">
      <span className="min-w-0 flex-1 basis-40">
        <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{name}</span>
        <span className="block text-[13px] text-text-muted">{what}</span>
      </span>
      {children}
    </li>
  );
}

const more = (n: number, what: string) => (n ? <li className="px-3 py-2 text-sm text-text-muted">{n === 1 ? `1 more ${what}` : `${n} more ${what}s`} on roles you can’t see.</li> : null);

export function Leftovers({ view }: { view: OffboardingPage }) {
  const { listed } = view;
  const left = listed.links.length + listed.hiddenLinks + listed.interviews.length + listed.hiddenInterviews > 0 || listed.calendar || listed.timeOff !== null;
  if (!left) return null;
  if (!view.mayManageAccess) return <p className="m-0 mt-1 text-sm">Something is still listed for them. Ask a Portal admin.</p>;
  return (
    <ul className="m-0 mt-2 list-none divide-y divide-divider rounded-(--radius) border border-border p-0">
      {listed.interviews.map((i) => (
        <Line key={i.id} name={i.candidate} what={`Interview · ${i.roleTitle} · ${i.startsAt ? formatDayTime(i.startsAt) : "No time picked yet"}`}>
          <Link href={`/roles/${i.roleId}/applications/${i.applicationId}`} className={act} aria-label={`Change the interview with ${i.candidate}`}>
            Change
          </Link>
        </Line>
      ))}
      {more(listed.hiddenInterviews, "interview")}
      {listed.links.map((l) => (
        <Line key={l.id} name={l.label} what={`Committee link · ${l.roleTitle}`}>
          <TurnOffLink id={l.id} label={l.label} role={l.roleTitle} />
        </Line>
      ))}
      {more(listed.hiddenLinks, "link")}
      {listed.calendar ? (
        <Line name="Google Calendar" what="They connected the hiring calendar, and new interviews still go on it.">
          <Link href="/settings/calendar" className={act}>
            Calendar settings
          </Link>
        </Line>
      ) : null}
      {listed.timeOff ? (
        <Line
          name="Time off"
          what={[listed.timeOff.waiting ? `${listed.timeOff.waiting} still waiting; nobody needs to answer now.` : "", listed.timeOff.approver ? "They answer requests. Choose someone else." : ""].filter(Boolean).join(" ")}
        >
          {listed.timeOff.approver ? (
            <Link href="/settings/time-off" className={act}>
              Time off settings
            </Link>
          ) : null}
        </Line>
      ) : null}
    </ul>
  );
}
