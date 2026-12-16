import type { Metadata } from "next";
import Link from "next/link";
import { getJob, NOT_TAKING_APPLICATIONS } from "@/src/access/public";
import { BriefcaseBusiness } from "@/app/ui/icons";
import { button } from "@/app/ui/styles";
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
      openGraph: { type: "website", siteName: SITE, images: [{ url: "/jobs/opengraph-image", width: 1200, height: 630, alt: "Open positions at Christ Community Church" }] },
      twitter: { card: "summary_large_image", images: ["/jobs/opengraph-image"] },
    };
  }
  const title = `${job.title} · ${SITE}`;
  const description = descriptionText(job.publicDescription, 160) || `Open position at ${SITE}.`;
  const image = `/jobs/${job.id}/opengraph-image`;
  return {
    metadataBase,
    title,
    description,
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
 * E11-REQ-09: the job page, in the careers format (all of the story-17 and
 * 4.x behaviour below is unchanged). The apply page (E04-REQ-03..07, 14): the role's description, "What happens
 * next" with the role's own candidate steps in order (INV-4, E04-REQ-04), then
 * the form with the role's own questions and the privacy notice above Submit. A role
 * that is unknown, Draft, not Open or offline shows only "not taking
 * applications", with no form. Story 17 (E07-REQ-108..110): the description,
 * a short "How it works" with "See all steps" (the full process and the role's
 * steps stay on the page before Submit), then the form; below 760px a fixed
 * Apply button jumps to the form.
 */
export default async function ApplyPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const job = await getJob(roleId);
  if (!job) {
    return (
      <section className="flex flex-col gap-5" data-testid="not-taking-applications" aria-labelledby="closed-title">
        <h1 id="closed-title" className="brand-headline">
          Join our team
        </h1>
        <div className="flex flex-col items-center gap-1 rounded-(--radius-lg) border border-border bg-surface px-5 py-10 text-center shadow-card">
          <BriefcaseBusiness size={24} className="mb-1 text-text-muted" />
          <p className="text-base font-semibold">{NOT_TAKING_APPLICATIONS}</p>
          <p className="text-sm text-text-muted">New roles are posted on our careers page first.</p>
          <Link href="/jobs" className={`${button({ variant: "secondary" })} mt-4 min-h-11`}>
            See open positions
          </Link>
        </div>
      </section>
    );
  }

  return <JobPosting job={job} />;
}
