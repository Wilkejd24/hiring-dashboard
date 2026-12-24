import type { OpenJobs } from "@/src/access/communication-answers";
import { JobItem } from "./job-row";

/** Things to make from requests, in the order they are due. */
export function Jobs({ title, work, showOwner = false }: { title: string; work: OpenJobs; showOwner?: boolean }) {
  if (work.jobs.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2" data-testid="request-jobs">
      <h2 className="m-0 text-base">{title}</h2>
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {work.jobs.map((j) => (
          <JobItem key={j.id} job={j} name={j.name} title={j.what} today={work.today} canChange showOwner={showOwner} />
        ))}
      </ul>
    </section>
  );
}
