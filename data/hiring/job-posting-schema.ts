import type { Church } from "@/data/core/church";
import { descriptionHtml, descriptionText } from "./description";
import { CHURCH_TIME_ZONE } from "@/data/core/church-date";
import type { PublicRoleDetail } from "./public-roles";
import { PAY_UNITS } from "./model";

const EMPLOYMENT_TYPE: Record<string, string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  contract: "CONTRACTOR",
  temporary: "TEMPORARY",
  internship: "INTERN",
};

/** The offset of the church's time zone on a calendar day (`-06:00` in winter, `-05:00` in summer), read at noon so a change at 2 am cannot matter. */
function churchOffset(day: string): string {
  const noon = new Date(`${day}T12:00:00Z`);
  const part = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, timeZoneName: "longOffset" })
    .formatToParts(noon)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(part ?? "");
  return m ? `${m[1]}${m[2]}:${m[3]}` : "-06:00";
}

/** E13-REQ-23: the last second of the apply-by day in church time, ISO 8601 with its offset; null when no date. */
function endOfChurchDay(day: string | null): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return `${day}T23:59:59${churchOffset(day)}`;
}

/** E13-REQ-23: schema.org MonetaryAmount for the pay range, or null when no pay is set. */
function baseSalary(job: Pick<PublicRoleDetail, "payMin" | "payMax" | "payUnit">): Record<string, unknown> | null {
  if (job.payMin == null || !PAY_UNITS.some((u) => u.value === job.payUnit)) return null;
  const range = job.payMax != null && job.payMax !== job.payMin ? { minValue: job.payMin, maxValue: job.payMax } : { value: job.payMin };
  return {
    "@type": "MonetaryAmount",
    currency: "USD",
    value: { "@type": "QuantitativeValue", ...range, unitText: (job.payUnit as string).toUpperCase() },
  };
}

/**
 * E12-REQ-12: schema.org JobPosting data for one listed role, or null when the
 * church's street or country is missing (Google rejects a posting without a
 * location, so none is better than a broken one). The description is the
 * Markdown rendered with the page's own allowlist.
 */
export function jobPostingJsonLd(
  job: Pick<PublicRoleDetail, "id" | "title" | "publicDescription" | "employmentType" | "location" | "openedAt" | "updatedAt" | "applyBy" | "payMin" | "payMax" | "payUnit">,
  church: Church,
  origin: string,
): Record<string, unknown> | null {
  const { address } = church;
  if (!address.street.trim() || !address.country.trim()) return null;
  const description = descriptionHtml(job.publicDescription);
  if (!descriptionText(job.publicDescription, 10)) return null; // Google rejects an empty description
  const posted = (job.openedAt ?? job.updatedAt).toISOString().slice(0, 10);
  const type = job.employmentType ? EMPLOYMENT_TYPE[job.employmentType] : undefined;
  const validThrough = endOfChurchDay(job.applyBy);
  const salary = baseSalary(job);
  const remote = job.location?.trim().toLowerCase() === "remote";
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description,
    datePosted: posted,
    ...(validThrough ? { validThrough } : {}),
    ...(type ? { employmentType: type } : {}),
    ...(salary ? { baseSalary: salary } : {}),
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
