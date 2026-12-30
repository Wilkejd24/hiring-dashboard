import { actorFromSession } from "@/data/access";
import { listTasksWithSteps } from "@/data/access/offboarding-own";
import Link from "@/components/controls/link";
import { requireStaffSession } from "@/data/identity/session";
import { SavedMessage } from "@/components/display/saved-message";
import { TaskList } from "./task-list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your tasks" };

/**
 * Story 20.3: all of the reader's open onboarding tasks, with the written details, and those done in the last 30 days.
 * Story 26.8: their offboarding steps are among them.
 * Anyone signed in may open it, and it only ever holds their own. No link leads from here into hiring or onboarding.
 */
export default async function MyTasksPage() {
  const staff = await requireStaffSession();
  const { open, done, today } = await listTasksWithSteps(actorFromSession(staff));
  return (
    <section className="flex flex-col gap-7 min-[760px]:px-2" data-testid="my-tasks">
      <header className="flex flex-col gap-1">
        <p className="m-0 text-sm text-text-muted">
          <Link href="/" className="underline underline-offset-4 max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
            Home
          </Link>{" "}
          › Your tasks
        </p>
        <h1>Your tasks</h1>
      </header>
      <section className="flex flex-col gap-2.5" aria-labelledby="my-tasks-open" data-testid="my-tasks-open">
        <h2 id="my-tasks-open" className="m-0">
          To do
        </h2>
        {open.length > 0 ? <TaskList tasks={open} today={today} /> : <p className="m-0 text-base">You have nothing to do right now.</p>}
      </section>
      {done.length > 0 ? (
        <section className="flex flex-col gap-2.5" aria-labelledby="my-tasks-done" data-testid="my-tasks-done">
          <h2 id="my-tasks-done" className="m-0">
            Done in the last 30 days
          </h2>
          <TaskList tasks={done} today={today} />
        </section>
      ) : null}
      <SavedMessage />
    </section>
  );
}
