import type { WelcomeView } from "@/src/access/applicant";
import { formatLongDay } from "@/src/hiring/start-date";

/** `13:30` as "1:30 PM". Only for a real `HH:MM`; anything else is returned as it is. */
export function formatClock(time: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) return time;
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

const card = "rounded-lg border border-alabaster bg-white p-5";

/**
 * Epic 8 story 8.5 (E08-REQ-36, 39): the new hire's welcome page, in place of the applicant page once they are Hired
 * with onboarding. Role, start date, when and where to arrive, who to ask for, what to bring, the first-day schedule
 * and their own tasks. Logistics only (INV-8). One column, wrapping text, no sideways scrolling on a phone.
 */
export function Welcome({ welcome, taskList }: { welcome: WelcomeView; taskList?: React.ReactNode }) {
  return (
    <article className="flex flex-col gap-6" data-testid="welcome-page">
      <div>
        <p className="eyebrow">Welcome</p>
        <h1 className="break-words text-3xl" data-testid="welcome-heading">
          Welcome, {welcome.firstName}
        </h1>
        <p className="mt-2 break-words text-lg" data-testid="welcome-role">
          {welcome.roleTitle}
        </p>
        <p className="mt-1 tabular-nums" data-testid="welcome-start">
          You start <time dateTime={welcome.startDate}>{formatLongDay(welcome.startDate)}</time>
        </p>
      </div>

      {welcome.arrivalTime || welcome.place ? (
        <section className={card} aria-labelledby="welcome-arrive-title" data-testid="welcome-arrive">
          <h2 id="welcome-arrive-title" className="text-xl">
            When and where
          </h2>
          <dl className="mt-3 flex flex-col gap-3">
            {welcome.arrivalTime ? (
              <div>
                <dt className="text-sm font-semibold">Arrive at</dt>
                <dd className="tabular-nums" data-testid="welcome-arrival">
                  {formatClock(welcome.arrivalTime)}
                </dd>
              </div>
            ) : null}
            {welcome.place ? (
              <div>
                <dt className="text-sm font-semibold">Place</dt>
                <dd className="whitespace-pre-wrap break-words" data-testid="welcome-place">
                  {welcome.place}
                </dd>
              </div>
            ) : null}
          </dl>
        </section>
      ) : null}

      {welcome.contact ? (
        <section className={card} aria-labelledby="welcome-contact-title" data-testid="welcome-contact">
          <h2 id="welcome-contact-title" className="text-xl">
            Who to ask for
          </h2>
          <p className="mt-2 break-words font-semibold">{welcome.contact.name}</p>
          <p className="break-all">
            <a href={`mailto:${welcome.contact.email}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {welcome.contact.email}
            </a>
          </p>
        </section>
      ) : null}

      {welcome.bring ? (
        <section className={card} aria-labelledby="welcome-bring-title" data-testid="welcome-bring">
          <h2 id="welcome-bring-title" className="text-xl">
            What to bring
          </h2>
          <p className="mt-2 whitespace-pre-wrap break-words">{welcome.bring}</p>
        </section>
      ) : null}

      {welcome.schedule.length > 0 ? (
        <section className={card} aria-labelledby="welcome-schedule-title" data-testid="welcome-schedule">
          <h2 id="welcome-schedule-title" className="text-xl">
            Your first day
          </h2>
          <ol className="mt-3 flex list-none flex-col gap-3 p-0">
            {welcome.schedule.map((item, i) => (
              <li key={i} className="grid grid-cols-[5.5rem_1fr] gap-2" data-testid="welcome-schedule-item">
                <span className="font-semibold tabular-nums">{formatClock(item.time)}</span>
                <span className="break-words">{item.title}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {taskList ?? (
        welcome.tasks.length > 0 ? (
          <section className={card} aria-labelledby="welcome-tasks-title" data-testid="welcome-tasks">
            <h2 id="welcome-tasks-title" className="text-xl">
              Your tasks
            </h2>
            <ul className="mt-3 flex list-none flex-col gap-3 p-0">
              {welcome.tasks.map((t) => (
                <li key={t.id} className="break-words" data-testid="welcome-task">
                  <b>{t.title}</b>
                  <span className="block text-sm text-[#6d6a66]">
                    Due <time dateTime={t.dueDate}>{formatLongDay(t.dueDate)}</time> · {t.state === "done" ? "Done" : "To do"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null
      )}

      <p className="text-sm text-[#6d6a66]">This page is personal. Don&apos;t share its link.</p>
    </article>
  );
}
