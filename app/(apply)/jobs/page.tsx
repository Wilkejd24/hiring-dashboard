import { listJobs } from "@/src/access/public";
import { JobBoard } from "./job-board";

export const dynamic = "force-dynamic";

export const metadata = { title: "Careers · Christ Community Church" };

/**
 * E11-REQ-06: the careers page. The hero is static; the "Open positions" card
 * (count, filters, department groups, empty states) is `JobBoard`, which
 * filters in the browser and shows every role without JavaScript.
 */
export default async function JobsPage() {
  const jobs = await listJobs();
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="careers-title" className="flex flex-col gap-3">
        <p className="text-[13px] font-semibold text-accent-soft-text">Christ Community Church</p>
        <h1 id="careers-title" className="brand-headline">
          Join our team
        </h1>
        <p className="max-w-[600px] text-base">
          Every role here helps our church family love God and serve our neighbours. Find a position below; applying takes about 15 minutes and works on your phone.
        </p>
      </section>
      <JobBoard jobs={jobs.map(({ id, title, department, location, employmentType }) => ({ id, title, department, location, employmentType }))} />
    </div>
  );
}
