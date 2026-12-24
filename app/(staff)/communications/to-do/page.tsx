import type { Metadata } from "next";
import { Card } from "@/app/ui/card";
import { EmptyState } from "@/app/ui/empty-state";
import { Check } from "@/app/ui/icons";
import { listAllJobs } from "@/src/access/communication-answers";
import { getToDo, type ToDo } from "@/src/access/communications";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { load } from "../load";
import { RequestsWaiting } from "../requests-waiting";
import { Jobs } from "../requests/jobs";
import { JobList, type Job } from "./job-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "To do · Communications" };

/** Story 22.2: what is not ready, by day: mine first, then everyone else's. */
export default async function ToDoPage() {
  const found = await load((actor) => getToDo(actor));
  if (!found) return <Refused />;
  const work = found.data;
  const making = await load((actor) => listAllJobs(actor));
  const jobs = jobsOf(work);
  const mine = jobs.filter((j) => j.ownerId === work.me);
  const others = jobs.filter((j) => j.ownerId !== work.me);
  return (
    <section className="mx-auto flex w-full max-w-[860px] flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1>To do</h1>
        <p className="text-sm font-semibold text-text-muted">{work.lateItems === 0 ? "Nothing is late" : work.lateItems === 1 ? "1 thing is late" : `${work.lateItems} things are late`}</p>
      </header>
      {/* Story 22.3: requests waiting for an answer, above the work. */}
      <RequestsWaiting />
      {/* Story 22.6: what is being made for the ones answered yes. */}
      {making ? <Jobs title="Being made" work={making.data} showOwner /> : null}
      {jobs.length === 0 ? (
        <Card>
          <EmptyState icon={<Check size={24} />} title={making?.data.jobs.length ? "Nothing else on the plan to do" : "Everything is ready"} hint="Anything on the plan that is not ready yet shows here." />
        </Card>
      ) : (
        <>
          <JobList title="Yours" jobs={mine} today={work.today} empty="Nothing of yours is waiting." />
          {others.length > 0 ? <JobList title="Everyone else’s" jobs={others} today={work.today} showOwner /> : null}
        </>
      )}
      <SavedMessage />
    </section>
  );
}

/** One list of places not ready and design steps to come, in the order of their days, late first. */
function jobsOf(work: ToDo): Job[] {
  const places: Job[] = work.places.map((p) => ({ kind: "place", ...p }));
  const design: Job[] = work.design.map((d) => ({ kind: "design", ...d }));
  return [...design, ...places].sort((a, b) => Number(b.due.kind === "late") - Number(a.due.kind === "late") || a.day.localeCompare(b.day));
}
