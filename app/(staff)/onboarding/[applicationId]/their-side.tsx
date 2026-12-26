// What the new hire has done on their own page: whether they opened it, and which of their tasks are left.

import type { NewHire } from "@/data/access/onboarding-staff";
import { addDays } from "@/data/hiring/start-date";
import { churchDate } from "@/data/core/church-date";
import { formatDay, formatDayTime, formatTime } from "@/components/formatting/format";

export function TheirSide({ hire, first }: { hire: NewHire; first: string }) {
  const { view } = hire;
  const { today } = view;
  const opened = hire.openedPageAt;
  const theirs = view.tasks.filter((t) => t.assigneeKind === "new_hire" && t.state !== "skipped");
  const theirsLeft = theirs.filter((t) => t.state === "open");
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="their-side" data-testid="new-hire-side">
      <h2 id="their-side" className="m-0">
        {first}&apos;s side
      </h2>
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="new-hire-opened">
          <p className="m-0 font-semibold">{opened ? "Opened their page" : "Hasn't opened their page"}</p>
          <p className="m-0 text-sm text-text-muted">
            {opened ? whenOpened(opened, today) : view.welcome.sentAt ? `Welcome sent ${formatDay(view.welcome.sentAt)}` : "The welcome hasn't been sent."}
          </p>
        </li>
        <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="new-hire-their-tasks">
          <p className="m-0 font-semibold">{theirs.length === 0 ? "No tasks of their own" : `${theirs.length - theirsLeft.length} of ${theirs.length} tasks done`}</p>
          {theirsLeft.length > 0 ? <p className="m-0 break-words text-sm text-text-muted">Left: {theirsLeft.map((t) => t.title).join(", ")}</p> : null}
        </li>
      </ul>
    </section>
  );
}

function whenOpened(at: Date, today: string): string {
  const day = churchDate(at);
  if (day === today) return `Today, ${formatTime(at)}`;
  return day === addDays(today, -1) ? `Yesterday, ${formatTime(at)}` : formatDayTime(at);
}
