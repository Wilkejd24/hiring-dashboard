import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getJob } from "@/src/access/public";
import { CHURCH } from "@/src/core/church";
import { jobPostingJsonLd, jsonLdScript } from "@/src/hiring/job-posting-schema";
import { descriptionText } from "@/src/hiring/description";
import { appOrigin } from "../og/origin";
import { JobPosting } from "./job-posting";

export const dynamic = "force-dynamic";

const SITE = "Christ Community Church";

/**
 * E12-REQ-07: the title and link card of a listed job. An unknown, Draft or
 * offline role keeps the generic title and the list image: no draft title or
 * description is ever put in the HTML.
 */
export async function generateMetadata({ params }: { params: Promise<{ roleId: string }> }): Promise<Metadata> {
  const { roleId } = await params;
  const job = await getJob(roleId);
  const metadataBase = new URL(await appOrigin());
  if (!job) {
    return {
      metadataBase,
      title: `Job · ${SITE}`,
      robots: { index: false, follow: false },
      openGraph: { type: "website", siteName: SITE, images: [{ url: "/jobs/opengraph-image", width: 1200, height: 630, alt: "Open positions at Christ Community Church" }] },
      twitter: { card: "summary_large_image", images: ["/jobs/opengraph-image"] },
    };
  }
  const title = `${job.title} · ${SITE}`;
  const description = job.listingHook || descriptionText(job.publicDescription, 160) || `Open position at ${SITE}.`;
  const image = `/jobs/${job.id}/opengraph-image`;
  return {
    metadataBase,
    title,
    description,
    alternates: { canonical: `/jobs/${job.id}` },
    openGraph: {
      title,
      description,
      type: "website",
      siteName: SITE,
      url: `/jobs/${job.id}`,
      images: [{ url: image, width: 1200, height: 630, alt: `${job.title} at ${SITE}` }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/**
 * E11-REQ-09, story 15.1: the job posting: title, details, the description,
 * Share and Apply. The form is on its own page, `/jobs/<id>/apply`; the steps
 * information is no longer shown here (hiring manager, 2026-12-16). A role that
 * is unknown, Draft, not Open or offline is a 404 (E12-REQ-13).
 */
export default async function ApplyPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const job = await getJob(roleId);
  // E12-REQ-13: unknown, Draft, closed and offline roles are a real 404 (see not-found.tsx).
  if (!job) notFound();
  const origin = await appOrigin();
  const data = jobPostingJsonLd(job, CHURCH, origin);
  return (
    <>
      {data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(data) }} /> : null}
      <JobPosting job={job} />
    </>
  );
}
