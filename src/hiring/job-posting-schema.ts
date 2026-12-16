import type { Church } from "@/src/core/church";
import { descriptionHtml, descriptionText } from "./description";
import type { PublicRoleDetail } from "./intake";

const EMPLOYMENT_TYPE: Record<string, string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  contract: "CONTRACTOR",
  temporary: "TEMPORARY",
  internship: "INTERN",
};

/**
 * E12-REQ-12: schema.org JobPosting data for one listed role, or null when the
 * church's street or country is missing (Google rejects a posting without a
 * location, so none is better than a broken one). The description is the
 * Markdown rendered with the page's own allowlist.
 */
export function jobPostingJsonLd(
  job: Pick<PublicRoleDetail, "id" | "title" | "publicDescription" | "employmentType" | "location" | "openedAt" | "updatedAt">,
  church: Church,
  origin: string,
): Record<string, unknown> | null {
  const { address } = church;
  if (!address.street.trim() || !address.country.trim()) return null;
  const description = descriptionHtml(job.publicDescription);
  if (!descriptionText(job.publicDescription, 10)) return null; // Google rejects an empty description
  const posted = (job.openedAt ?? job.updatedAt).toISOString().slice(0, 10);
  const type = job.employmentType ? EMPLOYMENT_TYPE[job.employmentType] : undefined;
  const remote = job.location?.trim().toLowerCase() === "remote";
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description,
    datePosted: posted,
    ...(type ? { employmentType: type } : {}),
    hiringOrganization: { "@type": "Organization", name: church.name, sameAs: church.website, logo: new URL(church.logoPath, origin).href },
    ...(remote
      ? { jobLocationType: "TELECOMMUTE", applicantLocationRequirements: { "@type": "Country", name: address.country } }
      : {
          jobLocation: {
            "@type": "Place",
            address: {
              "@type": "PostalAddress",
              streetAddress: address.street,
              addressLocality: address.locality,
              addressRegion: address.region,
              postalCode: address.postalCode,
              addressCountry: address.country,
            },
          },
        }),
    directApply: true,
    identifier: { "@type": "PropertyValue", name: church.name, value: job.id },
    url: `${origin}/jobs/${job.id}`,
  };
}

/** JSON for a `<script type="application/ld+json">`: `<` is escaped so no text can close the tag. */
export function jsonLdScript(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
