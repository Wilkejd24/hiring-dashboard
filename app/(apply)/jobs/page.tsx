import Link from "next/link";
import { listJobs } from "@/src/access/public";

export const dynamic = "force-dynamic";

export const metadata = { title: "Jobs · Christ Community Church" };

/** The first lines of a description for the list; the role page shows it whole. */
function excerpt(text: string, max = 280): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

/** E04-REQ-02: every role that is Open and taking applications online, with title and description. */
export default async function JobsPage() {
  const jobs = await listJobs();
  return (
    <section className="flex flex-col gap-5">
      <h1 className="brand-headline">Jobs</h1>
      <p>Open positions at Christ Community Church. Applying takes about 15 minutes and works on your phone.</p>
      {jobs.length === 0 ? (
        <p className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="no-jobs">
          No positions are open right now. Please check back later.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0" data-testid="job-list">
          {jobs.map((job) => (
            <li key={job.id} className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="job">
              <h2 className="text-xl">{job.title}</h2>
              <p className="mt-2 break-words text-text-muted">{excerpt(job.publicDescription)}</p>
              <Link
                href={`/jobs/${job.id}`}
                className="mt-4 inline-flex min-h-11 items-center rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white no-underline hover:border-accent-hover hover:bg-accent-hover"
              >
                View and apply<span className="sr-only"> for {job.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
