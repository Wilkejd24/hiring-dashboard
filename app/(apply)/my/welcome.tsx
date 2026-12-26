import type { WelcomeView } from "@/data/access/applicant";
import type { HireTaskView } from "@/data/hiring/new-hire-task-views";
import { Avatar } from "@/components/display/avatar";
import Link from "@/components/controls/link";
import { churchDate } from "@/data/core/church-date";
import { countdownLabel, formatClock, formatStartDay, nextTask } from "@/data/hiring/hire-page-model";
import { formatChurchDate } from "@/components/formatting/format";
import { QuickWord } from "./quick-word-card";
import { WelcomeTaskList } from "./welcome-tasks/task-list";

const card = "rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card";
const bigButton = "flex min-h-12 w-full items-center justify-center rounded-(--radius) px-4 text-base font-semibold no-underline hover:no-underline";
const primary = `${bigButton} border border-accent bg-accent text-white hover:bg-accent-hover`;
const secondary = `${bigButton} border border-border-strong bg-surface text-text hover:bg-surface-subtle`;
const off = "disabled:cursor-not-allowed disabled:opacity-60";

const PERSON_LINES = {
  contact: "Who to ask for on your first day",
  buddy: "Your buddy. Ask anything, any time.",
  supervisor: "Your supervisor",
} as const;

/** A disclosure's summary: a 44px row with a chevron that turns when open. */
function Summary({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden" data-testid={testId}>
      <span className="min-w-0 break-words">{children}</span>
      <span aria-hidden="true" className="shrink-0 text-xl leading-none text-text-muted group-open:rotate-90">
        ›
      </span>
    </summary>
  );
}

function NextForYou({ tasks, firstName, preview }: { tasks: HireTaskView[]; firstName: string; preview: boolean }) {
  const next = nextTask(tasks);
  const done = tasks.filter((t) => t.state === "done").length;
  // Open tasks the hire can't do yet still count as not done.
  const waiting = !next && done < tasks.length;
  return (
    <section className={card} aria-labelledby="welcome-tasks-title" data-testid="welcome-tasks">
      {next ? (
        <div data-testid="welcome-next">
          <p className="text-sm font-semibold text-accent-soft-text">
            Next for you · due <time dateTime={next.dueDate}>{formatChurchDate(next.dueDate)}</time>
          </p>
          <h2 id="welcome-tasks-title" className="mt-1 break-words text-xl">
            {next.title}
          </h2>
          {next.details ? <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-text-muted">{next.details}</p> : null}
          <div className="mt-4">
            {preview ? (
              <button type="button" disabled className={`${primary} ${off}`}>
                Start
              </button>
            ) : (
              <Link href={`/my/welcome-tasks/${next.id}`} className={primary} aria-label={`Start: ${next.title}`} data-testid="welcome-next-start">
                Start
              </Link>
            )}
          </div>
        </div>
      ) : waiting ? (
        <div data-testid="welcome-nothing-now">
          <h2 id="welcome-tasks-title" className="text-xl">
            Nothing to do right now
          </h2>
          <p className="mt-1">We&apos;re still getting the rest ready. Please check back in a few days.</p>
        </div>
      ) : (
        <div data-testid="welcome-all-done">
          <h2 id="welcome-tasks-title" className="text-xl">
            All done. Thank you, {firstName}!
          </h2>
          <p className="mt-1">There&apos;s nothing left on your list. We can&apos;t wait to have you here.</p>
        </div>
      )}
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
        <div className="h-full rounded-full bg-sage" style={{ width: `${Math.round((done / tasks.length) * 100)}%` }} />
      </div>
      <p className="mt-2 text-text-muted" data-testid="welcome-progress">
        {done} of {tasks.length} done{next && done > 0 ? ". Nice work." : ""}
      </p>
      <details className="group mt-2">
        <Summary testId="welcome-see-all">See all</Summary>
        <div className="mt-2">
          <WelcomeTaskList tasks={tasks} preview={preview} />
        </div>
      </details>
    </section>
  );
}

/**
 * The new hire's page (E08-REQ-36, 39; story 20.1), in place of the applicant page once they are Hired with
 * onboarding: days to go, a note, the next task, the first day, the people they will meet and good to know. A section
 * with nothing in it is left out. `preview` is the staff's "See their page": the same page with nothing to press.
 * One column, wrapping text, no sideways scrolling at 320px.
 */
export function Welcome({ welcome, tasks, preview = false, now = new Date() }: { welcome: WelcomeView; tasks: HireTaskView[]; preview?: boolean; now?: Date }) {
  const today = churchDate(now);
  const countdown = countdownLabel(today, welcome.startDate);
  const { arrivalTime, place, bring, schedule, note, people, goodToKnow } = welcome;
  const firstDay = Boolean(arrivalTime || place || bring || schedule.length > 0);
  return (
    <article className="flex flex-col gap-4" data-testid="welcome-page">
      <header className="relative isolate -mx-4 -mt-6 flex min-h-[23rem] flex-col items-start justify-end overflow-hidden px-6 pt-24 pb-6 text-white sm:mx-0 sm:mt-0 sm:min-h-[22rem] sm:rounded-(--radius-lg)">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed file already sized for the web, as on /jobs */}
        <img src="/careers/lobby.webp" alt="" className="absolute inset-0 -z-20 size-full object-cover object-[65%_20%]" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-t from-charcoal/95 via-charcoal/65 to-charcoal/10" />
        {countdown ? (
          <p className="mb-3 rounded-full bg-surface px-4 py-1.5 font-semibold text-accent-soft-text" data-testid="welcome-countdown">
            {countdown}
          </p>
        ) : null}
        <h1 className="max-w-full break-words text-4xl font-extrabold" data-testid="welcome-heading">
          Welcome, {welcome.firstName}!
        </h1>
        <p className="mt-2 max-w-full break-words text-lg">
          <span data-testid="welcome-role">{welcome.roleTitle}</span> ·{" "}
          <span data-testid="welcome-start">
            {welcome.startDate < today ? "started" : "starts"} <time dateTime={welcome.startDate}>{formatStartDay(welcome.startDate)}</time>
          </span>
        </p>
      </header>

      {note ? (
        <section className="rounded-(--radius-lg) border border-callout-border bg-callout-bg p-5 shadow-card" aria-labelledby="welcome-note-title" data-testid="welcome-note">
          <div className="flex items-center gap-3">
            <Avatar name={note.fromName} id={note.fromName} size={40} />
            <div className="min-w-0">
              <p className="break-words font-semibold">{note.fromName}</p>
              <h2 id="welcome-note-title" className="text-base font-normal text-text-muted">
                A note for you
              </h2>
            </div>
          </div>
          <p className="mt-3 whitespace-pre-line break-words">{note.text}</p>
        </section>
      ) : null}

      {tasks.length > 0 ? <NextForYou tasks={tasks} firstName={welcome.firstName} preview={preview} /> : null}

      <QuickWord card={welcome.quickWord} preview={preview} />

      {firstDay ? (
        <section className={card} aria-labelledby="welcome-arrive-title" data-testid="welcome-arrive">
          <h2 id="welcome-arrive-title" className="text-xl">
            Your first day
          </h2>
          {arrivalTime ? (
            <p className="mt-2">
              Arrive at{" "}
              <strong className="tabular-nums" data-testid="welcome-arrival">
                {formatClock(arrivalTime)}
              </strong>
            </p>
          ) : null}
          {place ? (
            <p className="mt-1 whitespace-pre-wrap break-words" data-testid="welcome-place">
              {place}
            </p>
          ) : null}
          {schedule.length > 0 ? (
            <ol className="mt-2 flex list-none flex-col divide-y divide-divider p-0" data-testid="welcome-schedule">
              {schedule.map((item, i) => (
                <li key={i} className="grid grid-cols-[5.5rem_1fr] items-center gap-3 py-3" data-testid="welcome-schedule-item">
                  <span className="font-semibold tabular-nums">{formatClock(item.time)}</span>
                  <span className="min-w-0 break-words">{item.title}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {bring ? (
            <div className="mt-3" data-testid="welcome-bring">
              <h3 className="text-base">What to bring</h3>
              <p className="whitespace-pre-wrap break-words">{bring}</p>
            </div>
          ) : null}
          <div className="mt-4">
            {preview ? (
              <button type="button" disabled className={`${secondary} ${off}`}>
                Add to my calendar
              </button>
            ) : (
              <a href="/my/first-day/ics" className={secondary} data-testid="welcome-calendar">
                Add to my calendar
              </a>
            )}
          </div>
        </section>
      ) : null}

      {people.length > 0 ? (
        <section className={card} aria-labelledby="welcome-people-title" data-testid="welcome-people">
          <h2 id="welcome-people-title" className="text-xl">
            People you&apos;ll meet
          </h2>
          <ul className="mt-2 flex list-none flex-col divide-y divide-divider p-0">
            {people.map((p) => (
              <li key={p.email} className="flex items-start gap-3 py-3" data-testid={p.roles.includes("contact") ? "welcome-contact" : "welcome-person"}>
                <Avatar name={p.name} id={p.name} size={40} />
                <div className="min-w-0">
                  <p className="break-words font-semibold">{p.name}</p>
                  {p.roles.map((role) => (
                    <p key={role} className="text-text-muted">
                      {PERSON_LINES[role]}
                    </p>
                  ))}
                  <a href={`mailto:${p.email}`} className="inline-flex min-h-11 max-w-full items-center break-all underline underline-offset-4">
                    {p.email}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {goodToKnow.length > 0 ? (
        <section className={card} aria-labelledby="welcome-know-title" data-testid="welcome-know">
          <h2 id="welcome-know-title" className="text-xl">
            Good to know
          </h2>
          <div className="mt-2 flex flex-col divide-y divide-divider">
            {goodToKnow.map((item, i) => (
              <details key={i} className="group" data-testid="welcome-know-item">
                <Summary>{item.question}</Summary>
                <p className="whitespace-pre-line break-words pb-3 text-text-muted">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      <p className="text-sm text-text-muted">This page is personal. Don&apos;t share its link.</p>
    </article>
  );
}
