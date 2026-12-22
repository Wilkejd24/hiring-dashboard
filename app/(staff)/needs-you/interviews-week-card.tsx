import { phoneLine } from "@/src/comms/interview-emails";
import Link from "@/app/ui/link";
import { Card } from "@/app/ui/card";
import { churchDate } from "@/src/core/church-date";
import type { InterviewThisWeek } from "@/src/hiring/needs-you";
import { addDays } from "@/src/hiring/start-date";
import { CHURCH_TIME_ZONE } from "../format";

const weekday = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "short", month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** E14-REQ-30: "Today" or "Tomorrow" in church time, otherwise the weekday and date ("Thu, Dec 18"). */
export function interviewDayLabel(startsAt: Date, now: Date): string {
  const day = churchDate(startsAt);
  const today = churchDate(now);
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  return weekday.format(startsAt);
}

const meetLinkOf = (i: InterviewThisWeek): string | null =>
  i.placeKind === "meet" && i.meetUrl ? i.meetUrl : i.placeKind === "video" && i.place?.startsWith("https://") ? i.place : null;

/** Today's interviews as one slim line each, at the top of Needs you. */
export function InterviewsToday({ rows, now }: { rows: InterviewThisWeek[]; now: Date }) {
  if (rows.length === 0) return null;
  return (
    <ul className="m-0 list-none divide-y divide-callout-border rounded-(--radius-lg) border border-callout-border bg-callout-bg p-0" aria-label="Interviews today" data-testid="interviews-today">
      {rows.map((i) => {
        const meet = meetLinkOf(i);
        return (
          <li key={i.interviewId} className="flex min-h-11 flex-wrap items-center gap-x-3 px-4 py-1 text-sm" data-testid="interview-this-week">
            <span className="font-semibold tabular-nums" data-testid="interview-this-week-when">
              {interviewDayLabel(i.startsAt, now)}, {clock.format(i.startsAt)}
            </span>
            <Link href={`/roles/${i.roleId}/applications/${i.applicationId}`} className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4">
              {i.name}
            </Link>
            <span className="text-text-muted">
              {i.typeName ?? i.title} · {meet ? i.roleTitle : `${whereOf(i)} · ${i.roleTitle}`}
            </span>
            {meet ? (
              <a href={meet} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4" data-testid="interview-this-week-meet">
                {i.placeKind === "meet" ? "Google Meet link" : "Video link"}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function whereOf(i: InterviewThisWeek): string {
  switch (i.placeKind) {
    case "meet":
      return "Google Meet";
    case "phone":
      return phoneLine(i.place) || "Phone";
    case "video":
      return "Video call";
    default:
      return i.place ?? "In person";
  }
}

/**
 * Epic 14, story 14.4 (E14-REQ-30): the coming week's interviews. Needs you shows
 * all of them to the hiring manager; the Roles page shows an interviewer their own.
 * Renders nothing when there are none. Each row opens the candidate's profile.
 */
export function InterviewsWeekCard({ rows, now }: { rows: InterviewThisWeek[]; now: Date }) {
  if (rows.length === 0) return null;
  return (
    <Card title="Interviews this week" count={rows.length} bodyClassName="p-0" data-testid="interviews-this-week">
      <ul className="divide-y divide-divider">
        {rows.map((i) => {
          const meet = meetLinkOf(i);
          return (
            <li key={i.interviewId} className="flex flex-col gap-1 px-5 py-3 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="interview-this-week">
              <div className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/roles/${i.roleId}/applications/${i.applicationId}`} className="font-semibold text-text no-underline hover:underline">
                  {i.name}
                </Link>
                <span className="text-[13px] text-text-muted">
                  {i.typeName ? `${i.typeName} · ` : ""}{i.lengthMinutes} min · {i.title} · {i.roleTitle}
                </span>
                <span className="text-[13px] text-text-muted">{whereOf(i)}</span>
              </div>
              <div className="flex flex-col gap-0.5 min-[760px]:items-end">
                <span className="text-sm font-semibold tabular-nums" data-testid="interview-this-week-when">
                  {interviewDayLabel(i.startsAt, now)}, {clock.format(i.startsAt)}
                </span>
                {meet ? (
                  <a href={meet} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[13px] font-semibold text-accent underline underline-offset-4" data-testid="interview-this-week-meet">
                    {i.placeKind === "meet" ? "Google Meet link" : "Video link"}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
