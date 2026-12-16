import type { Metadata } from "next";
import { listJobs } from "@/src/access/public";
import { appOrigin } from "./og/origin";
import { JobBoard } from "./job-board";

export const dynamic = "force-dynamic";

const SITE = "Christ Community Church";
const LIST_DESCRIPTION = "Open positions at Christ Community Church.";

/** E12-REQ-07: the page title and the link card (Open Graph, Twitter). The share image is `./opengraph-image`. */
export async function generateMetadata(): Promise<Metadata> {
  const title = `Careers · ${SITE}`;
  return {
    metadataBase: new URL(await appOrigin()),
    title,
    description: LIST_DESCRIPTION,
    alternates: { canonical: "/jobs" },
    openGraph: {
      title,
      description: LIST_DESCRIPTION,
      type: "website",
      siteName: SITE,
      url: "/jobs",
      images: [{ url: "/jobs/opengraph-image", width: 1200, height: 630, alt: "Open positions at Christ Community Church" }],
    },
    twitter: { card: "summary_large_image", title, description: LIST_DESCRIPTION, images: ["/jobs/opengraph-image"] },
  };
}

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
      <JobBoard jobs={jobs.map(({ id, title, department, location, employmentType, applyBy }) => ({ id, title, department, location, employmentType, applyBy }))} />
    </div>
  );
}
