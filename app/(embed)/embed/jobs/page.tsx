import type { Metadata } from "next";
import { listJobs } from "@/src/access/public";
import { employmentTypeLabel } from "@/src/hiring/model";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open positions · Christ Community Church",
  robots: { index: false, follow: false },
};

/** The same rule story 13.1 uses: lower case, `a-z 0-9 - _` only, 40 characters; empty means none. */
function cleanSource(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (value ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
}

const first = (raw: string | string[] | undefined) => (Array.isArray(raw) ? raw[0] : raw) ?? "";

/**
 * E13-REQ-10: the compact open-positions list the church website frames. Public
 * role fields only (title, department, location, type): no description, no
 * applicant data, no counts. Every link opens in a new tab and carries the
 * source (`website`, or the page's own `source` / `utm_source`).
 */
export default async function EmbedJobsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const source = cleanSource(query.source) || cleanSource(query.utm_source) || "website";
  const department = first(query.department).trim().toLowerCase();
  const all = await listJobs();
  const jobs = department ? all.filter((job) => (job.department ?? "").trim().toLowerCase() === department) : all;
  const suffix = `?source=${source}`;

  return (
    <main id="main" className="mx-auto flex w-full max-w-[960px] flex-col gap-3 px-4 py-4 text-base text-text">
      <h1 className="sr-only">Open positions at Christ Community Church</h1>
      {jobs.length === 0 ? (
        <p className="py-4 text-base font-semibold" data-testid="embed-empty">
          No open positions right now
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card" data-testid="embed-list">
          {jobs.map((job) => {
            const meta = [job.department, job.location, employmentTypeLabel(job.employmentType)].filter(Boolean).join(" · ");
            return (
              <li key={job.id}>
                <a
                  href={`/jobs/${job.id}${suffix}`}
                  target="_blank"
                  rel="noopener"
                  data-testid="embed-job"
                  className="flex min-h-11 flex-col gap-0.5 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline"
                >
                  <span className="break-words text-[15px] font-semibold text-accent">
                    {job.title}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </span>
                  {meta ? <span className="break-words text-sm text-text-muted">{meta}</span> : null}
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <p className="m-0">
        <a href={`/jobs${suffix}`} target="_blank" rel="noopener" data-testid="embed-all" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline underline-offset-4">
          See all open positions<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </main>
  );
}
