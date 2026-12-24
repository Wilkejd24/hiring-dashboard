import type { Metadata } from "next";
import { splitAddresses } from "@/src/core/addresses";
import { listJobs } from "@/src/access/public";
import { appOrigin } from "./og/origin";
import { ChurchStory } from "./church-story";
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
 * E11-REQ-06: the careers page, in the look of the church website's
 * redesigned pages (About, Serve): full-width bands under one photo banner. The banner is the layout's. Open positions are the
 * listed roles (`listJobs`); `JobBoard` filters them in the browser and shows
 * every one without JavaScript.
 */
export default async function JobsPage() {
  const jobs = await listJobs();
  const roles = jobs.map(({ id, title, location, department, employmentType, applyBy, listingHook, cardPhoto }) => ({
    id,
    title,
    location,
    department,
    employmentType,
    applyBy,
    listingHook,
    cardPhoto,
  }));
  // Once staff have their own address, the bare jobs address opens this page: their way on, if they came by an old bookmark.
  const staff = splitAddresses()?.staff;
  return (
    <div data-careers>
      <JobBoard jobs={roles} />
      <ChurchStory />
      {staff ? (
        <p className="m-0 py-4 text-center text-sm text-text-muted">
          On staff?{" "}
          <a href={staff} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" data-testid="staff-portal-link">
            Go to the staff portal
          </a>
        </p>
      ) : null}
    </div>
  );
}
