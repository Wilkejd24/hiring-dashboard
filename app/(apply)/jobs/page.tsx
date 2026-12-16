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
        <p className="rounded-lg border border-alabaster bg-white p-5" data-testid="no-jobs">
          No positions are open right now. Please check back later.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0" data-testid="job-list">
          {jobs.map((job) => (
            <li key={job.id} className="rounded-lg border border-alabaster bg-white p-5" data-testid="job">
              <h2 className="text-xl">{job.title}</h2>
              <p className="mt-2 break-words text-[#5e5b58]">{excerpt(job.publicDescription)}</p>
              <Link
                href={`/jobs/${job.id}`}
                className="mt-4 inline-flex min-h-11 items-center rounded-md border border-terracotta bg-terracotta px-4 text-base font-bold text-white no-underline hover:bg-terracotta-hover"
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
