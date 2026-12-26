import type { Metadata } from "next";
import { listJobs } from "@/data/access/public";
import { appOrigin } from "../../../data/platform/origin";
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
  return (
    <div data-careers>
      <JobBoard jobs={roles} />
      <ChurchStory />
    </div>
  );
}
