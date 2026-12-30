import type { MyTasks } from "@/data/access/my-tasks";
import Link from "@/components/controls/link";
import { addDays } from "@/data/hiring/start-date";
import { TaskList } from "../my-tasks/task-list";
import { SavedMessage } from "@/components/display/saved-message";

/** The one line for someone nothing needs. */
export const NOTHING = "Nothing needs you right now.";

/** Their own open tasks that are late or due within 7 days. */
export const dueSoon = (tasks: MyTasks) => {
  const week = addDays(tasks.today, 7);
  return tasks.open.filter((t) => t.dueDate <= week);
};

/**
 * Story 20.3: "Needs you today" for someone with no part in hiring: their own onboarding tasks that are late or due
 * within 7 days, late first. Later ones are one tap away. Nothing at all for someone who was given no task.
 */
export function HomeTasks({ tasks, alone, beside = false, headed = true }: { tasks: MyTasks; alone: boolean; beside?: boolean; headed?: boolean }) {
  const due = dueSoon(tasks);
  const any = tasks.open.length + tasks.done.length > 0;
  return (
    <>
      {due.length === 0 && alone ? <p className="m-0 text-base">{NOTHING}</p> : null}
      {any ? (
        <section
          className="flex flex-col gap-2.5"
          aria-labelledby={due.length && headed ? "home-needs-you" : undefined}
          aria-label={due.length && !headed ? "Your onboarding tasks" : undefined}
          data-testid="home-my-tasks"
        >
          {due.length > 0 ? (
            <>
              {headed ? <h2 id="home-needs-you">Needs you today</h2> : null}
              {/* Only what a row draws is sent to the browser. */}
              <TaskList tasks={due.map((t) => ({ id: t.id, title: t.title, hireName: t.hireName, startDate: t.startDate, dueDate: t.dueDate, doneAt: null, leaving: t.leaving, href: t.href }))} today={tasks.today} />
            </>
          ) : null}
          <p className="m-0 text-sm">
            <Link href="/my-tasks" className="inline-flex min-h-8 items-center font-semibold text-accent no-underline hover:underline max-[759px]:min-h-11" data-testid="home-all-tasks">
              See all your tasks
            </Link>
          </p>
        </section>
      ) : null}
      {/* Outside the section: the message stays when the last row goes. */}
      {/* Beside the Today list, that list already mounts it (once per page). */}
      {beside ? null : <SavedMessage />}
    </>
  );
}
