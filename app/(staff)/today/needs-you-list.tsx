"use client";

import { button } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import { LOGO } from "@/components/icons/icons";
import type { TodayData } from "@/data/access/today";
import { HOME_ROWS as ROWS, homeWaiting, needsYouTotal } from "@/data/hiring/needs-you-total";
import { formatChurchClock } from "@/data/hiring/slots";
import { TodayDialogs } from "./dialogs";
import { InterviewButtons, InterviewWhere, useInterviewFiles } from "./interviews";
import { WaitingRow } from "./waiting";

const rowClass = "flex gap-3 min-[760px]:items-center";
const bodyClass = "flex min-w-0 flex-1 flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between";

/** The module a Home row came from, drawn where Today draws the person's initials. */
export const moduleIcon = <LOGO.hiring size={20} className="mt-0.5 shrink-0 text-text-muted min-[760px]:mt-0" />;

/**
 * Story 19.2: "Needs you today" on Home, from the Today read: today's interviews, then what waits on the person, then
 * new applicants per role, five rows at most (other rows of the portal follow them), with Today's own buttons and dialogs. The dialogs stay mounted when the
 * list empties, so one stays up after its row has gone; with nothing to list, no section is shown.
 */
export function NeedsYou({ today, waiting, newByRole, late = 0, rateDue = false, others = [] }: Pick<TodayData, "today" | "waiting" | "newByRole"> & { /** Late onboarding tasks, for those who manage onboarding (story 19.26). */ late?: number; rateDue?: boolean; /** Other modules' rows, ready drawn. */ others?: React.ReactElement[] }) {
  const interviews = today.slice(0, ROWS);
  const rows = homeWaiting(interviews, waiting);
  const fresh = newByRole.slice(0, ROWS - interviews.length - rows.length);
  const total = needsYouTotal({ today, waiting, newByRole });
  return (
    <TodayDialogs>
      {total > 0 || late > 0 || rateDue || others.length > 0 ? (
        <section aria-labelledby="home-needs-you" className="flex flex-col gap-2.5" data-testid="home-needs-you">
          <h2 id="home-needs-you">Needs you today</h2>
          <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
            {interviews.map((i) => (
              <InterviewRow key={i.interviewId} i={i} />
            ))}
            {rows.map((r) => (
              <WaitingRow key={r.key} row={r} lead={moduleIcon} from={r.lines[0]!.kind === "quick_word" ? "Onboarding" : "Hiring"} />
            ))}
            {fresh.map((r) => (
              <li key={r.roleId} className="px-5 py-3.5 max-[759px]:px-4" data-testid="today-new">
                <div className={rowClass}>
                  {moduleIcon}
                  <div className={bodyClass}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <p className="m-0 break-words font-semibold">
                        {r.count === 1 ? "1 new applicant" : `${r.count} new applicants`} for {r.title}
                      </p>
                      <p className="m-0 text-sm text-text-muted">Hiring</p>
                    </div>
                    <Link href={r.href} prefetch={false} className={`${button({ variant: "secondary" })} shrink-0`} data-testid="today-review">
                      Review<span className="sr-only"> new applicants for {r.title}</span>
                    </Link>
                  </div>
                </div>
              </li>
            ))}
            {late > 0 ? <LateRow late={late} /> : null}
            {rateDue ? <RateCheckRow /> : null}
            {others}
          </ul>
          {total > ROWS ? (
            <p className="m-0 text-sm">
              <Link href="/today" className="inline-flex min-h-8 items-center font-semibold text-accent no-underline hover:underline max-[759px]:min-h-11" data-testid="home-see-all">
                See all in Hiring
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}
    </TodayDialogs>
  );
}

/** Story 19.26: what the Onboarding tile said. The number is the one beside New hires in the menu. */
function LateRow({ late }: { late: number }) {
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="home-late">
      <div className={rowClass}>
        <LOGO.onboarding size={20} className="mt-0.5 shrink-0 text-text-muted min-[760px]:mt-0" />
        <div className={bodyClass}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 break-words font-semibold">{late === 1 ? "1 onboarding task is late" : `${late} onboarding tasks are late`}</p>
            <p className="m-0 text-sm text-text-muted">Onboarding</p>
          </div>
          <Link href="/onboarding" prefetch={false} className={`${button({ variant: "secondary" })} shrink-0`}>
            Open<span className="sr-only"> Onboarding</span>
          </Link>
        </div>
      </div>
    </li>
  );
}

/** Story 21.1: the mileage rate is due a check against the IRS. */
function RateCheckRow() {
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="home-rate-check">
      <div className={rowClass}>
        <LOGO.receipts size={20} className="mt-0.5 shrink-0 text-text-muted min-[760px]:mt-0" />
        <div className={bodyClass}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 break-words font-semibold">Is the mileage rate still the IRS rate?</p>
            <p className="m-0 text-sm text-text-muted">Receipts</p>
          </div>
          <Link href="/settings/receipts/mileage" prefetch={false} className={`${button({ variant: "secondary" })} shrink-0`}>
            Check<span className="sr-only"> the mileage rate</span>
          </Link>
        </div>
      </div>
    </li>
  );
}

const KIND: Record<string, string> = { meet: "video interview", video: "video interview", phone: "phone interview" };

function InterviewRow({ i }: { i: TodayData["today"][number] }) {
  const files = useInterviewFiles(i);
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="today-interview">
      <div className={rowClass}>
        {moduleIcon}
        <div className={bodyClass}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 break-words font-semibold">
              <Link href={`/roles/${i.roleId}/applications/${i.applicationId}`} prefetch={false} className="text-text no-underline hover:underline">
                {i.name}, {KIND[i.placeKind ?? ""] ?? "interview"} at {formatChurchClock(i.startsAt)}
              </Link>
            </p>
            <p className="m-0 break-words text-sm text-text-muted">Hiring · {i.roleTitle}</p>
            <InterviewWhere i={i} />
            {files.error}
          </div>
          <InterviewButtons i={i} onResume={files.open} />
        </div>
      </div>
      {files.viewer}
    </li>
  );
}
