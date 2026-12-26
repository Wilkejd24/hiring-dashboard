import type { ReactNode } from "react";
import { button, link } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import type { TodayData, TodayRole } from "@/data/access/today";
import { TodayDialogs } from "./dialogs";
import { Interviews } from "./interviews";
import { QuietLine } from "./quiet";
import { WaitingList } from "./waiting";

/** Story 18.1: the sections of Today, in order. A section with nothing in it is not shown. */
export function TodayView({ data }: { data: TodayData }) {
  const interviews = data.today.length + data.later.length > 0;
  const time = data.newByRole.length + data.quiet.length + data.extras.length > 0;
  return (
    <TodayDialogs>
      {interviews ? <Interviews today={data.today} later={data.later} /> : null}
      {data.waiting.length > 0 ? (
        <Section id="today-waiting" title="Waiting on you">
          <WaitingList rows={data.waiting} />
        </Section>
      ) : null}
      {!interviews && data.waiting.length === 0 && !time ? (
        <p className="m-0 rounded-(--radius-lg) border border-border bg-surface px-5 py-4 font-semibold shadow-card" data-testid="today-caught-up">
          You’re all caught up. Nothing is waiting on you.
        </p>
      ) : null}
      {time ? (
        <Section id="today-time" title="When you have time">
          <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
            {data.newByRole.map((r, i) => (
              <li key={r.roleId} className="flex flex-col gap-3 px-5 py-3.5 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="today-new">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="m-0 font-semibold">
                    {r.count === 1 ? "1 new applicant" : `${r.count} new applicants`} for {r.title}
                  </p>
                  <p className="m-0 text-sm text-text-muted">No rating or note yet</p>
                </div>
                <Link href={r.href} prefetch={false} className={`${button({ variant: i === 0 ? "primary" : "secondary" })} shrink-0`} data-testid="today-review">
                  Review<span className="sr-only"> new applicants for {r.title}</span>
                </Link>
              </li>
            ))}
            {data.quiet.length > 0 ? <QuietLine rows={data.quiet} canMessage={data.canMessage} /> : null}
            {data.extras.map((x) => (
              <li key={x.key} className="flex flex-col gap-3 px-5 py-3.5 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between" data-testid="today-extra">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="m-0 font-semibold">{x.sentence}</p>
                  <p className="m-0 text-sm text-text-muted">{x.detail}</p>
                </div>
                {x.href ? (
                  <Link href={x.href} className={`${button({ variant: "secondary" })} shrink-0`} data-testid="today-extra-action">
                    {x.label}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {data.roles.length > 0 ? (
        <Section id="today-roles" title="Your roles">
          <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
            {data.roles.map((r) => (
              <Role key={r.roleId} role={r} />
            ))}
          </ul>
        </Section>
      ) : null}
    </TodayDialogs>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5" data-testid={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

function Role({ role: r }: { role: TodayRole }) {
  const board = `/roles/${r.roleId}?view=board`;
  return (
    <li className="flex flex-col gap-3 px-5 py-4 max-[759px]:px-4" data-testid="today-role">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3>
          <Link href={board} className={`${link} inline-flex min-h-8 items-center text-text max-[759px]:min-h-11`}>
            {r.title}
          </Link>
        </h3>
        <span className="text-sm text-text-muted">
          {r.active} active{r.onHold ? " · on hold" : ""}
        </span>
        {r.newThisWeek > 0 ? <span className="ml-auto text-sm font-semibold text-accent-soft-text">{r.newThisWeek} new this week</span> : null}
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(128px,1fr))] gap-2 p-0 max-[759px]:grid-cols-3">
        {r.stages.map((s) => (
          <li key={s.id} className={`flex ${s.count === 0 ? "max-[759px]:hidden" : ""}`} data-testid="today-stage">
            <Link href={board} className={`flex w-full flex-col rounded-(--radius) px-3 py-2 no-underline hover:underline ${s.count === 0 ? "bg-surface-subtle text-text-muted" : "bg-accent-soft text-text"}`}>
              <span className="text-lg font-bold tabular-nums">{s.count}</span>
              <span className="break-words text-[13px] text-text-muted">{s.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
