import type { Church } from "@/data/core/church";
import { descriptionHtml } from "./description";
import type { PublicRole } from "./public-roles";
import { employmentTypeLabel, PAY_UNITS } from "./model";

/**
 * The listed jobs as an XML feed in Indeed's format, for Indeed to read once
 * they approve it (element names and sources: the epic's research file,
 * section 8). Public fields only: nothing here that `/jobs` does not show. No
 * email address. Pure.
 */

export type FeedJob = PublicRole & { openedAt: Date | null };

const JOB_TYPE: Record<string, string> = { full_time: "fulltime", part_time: "parttime", contract: "contract", temporary: "temporary", internship: "internship" };

// XML 1.0 allows tab, line feed, carriage return and U+0020 up, without lone surrogates, U+FFFE or U+FFFF.
const INVALID = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

/** A CDATA section holding `text` exactly: a `]]>` inside is split so it cannot end the section. */
export function cdata(text: string): string {
  return `<![CDATA[${text.replace(INVALID, "").replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

const element = (name: string, value: string | null | undefined) => (value ? `<${name}>${cdata(value)}</${name}>` : null);
/** An element that is sent even when blank (a remote job's state and postal code). */
const blank = (name: string, value: string) => `<${name}>${cdata(value)}</${name}>`;

/** "$52000 - $60000 per year": the format asks for no commas and always a pay period. */
function salary(job: Pick<PublicRole, "payMin" | "payMax" | "payUnit">): string | null {
  if (job.payMin == null || !PAY_UNITS.some((u) => u.value === job.payUnit)) return null;
  const range = job.payMax != null && job.payMax !== job.payMin ? `$${job.payMin} - $${job.payMax}` : `$${job.payMin}`;
  return `${range} per ${job.payUnit}`;
}

/** "Mon, 08 Feb 2027": the apply-by day, with no time. */
const day = (value: string) => new Date(`${value}T12:00:00Z`).toUTCString().slice(0, 16);

function jobXml(job: FeedJob, church: Church, name: string, origin: string): string {
  const { address } = church;
  const location = job.location?.trim() || "";
  const remote = location.toLowerCase() === "remote";
  // "City, ST" is read as such; any other location, and none, is at the church.
  const place = /^([^,]+),\s*([A-Z]{2})$/.exec(location);
  const elsewhere = place && place[1]!.trim().toLowerCase() !== address.locality.toLowerCase() ? place : null;
  const where = remote
    ? [element("city", "Remote"), blank("state", ""), element("country", address.country), blank("postalcode", "")]
    : elsewhere
      ? [element("city", elsewhere[1]!.trim()), element("state", elsewhere[2]!), element("country", address.country)]
      : [element("city", address.locality), element("state", address.region), element("country", address.country), element("postalcode", address.postalCode), element("streetaddress", address.street)];
  const fields = [
    element("title", job.title),
    element("date", (job.openedAt ?? job.updatedAt).toUTCString()),
    element("referencenumber", job.id),
    element("url", `${origin}/jobs/${job.id}?source=indeed`),
    element("company", name),
    element("sourcename", name),
    ...where,
    element("description", descriptionHtml(job.publicDescription)),
    element("salary", salary(job)),
    element("jobtype", employmentTypeLabel(job.employmentType) ? JOB_TYPE[job.employmentType as string] : null),
    remote ? element("remotetype", "Fully remote") : null,
    element("expirationdate", job.applyBy ? day(job.applyBy) : null),
  ];
  return `  <job>\n${fields.filter(Boolean).map((f) => `    ${f}`).join("\n")}\n  </job>`;
}

/** The whole feed; with no jobs it is still a valid document. A job without a description is left out. */
export function jobFeedXml(jobs: FeedJob[], church: Church, origin: string, now: Date = new Date()): string {
  // The pages say "Christ Community Church"; only Google's data uses the legal name.
  const name = church.name.replace(/ - RCA$/, "");
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<source>",
    `  ${element("publisher", name)}`,
    `  ${element("publisherurl", `${origin}/jobs`)}`,
    `  ${element("lastBuildDate", now.toUTCString())}`,
    ...jobs.filter((j) => j.publicDescription.trim()).map((j) => jobXml(j, church, name, origin)),
    "</source>",
    "",
  ].join("\n");
}
