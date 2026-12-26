/**
 * E13-REQ-01..03: where an applicant came from. Pure (no database, no browser
 * APIs), so the careers pages' capture, the embed page and the intake share one
 * clean-up rule and one list of known sources.
 */

export type KnownSource = {
  key: string;
  label: string;
  /** Referrer hosts that map to this source: the domain itself or any subdomain. */
  domains: readonly string[];
};

/** The one list of known sources. Story 4's board list uses the same keys. */
export const KNOWN_SOURCES: readonly KnownSource[] = [
  { key: "indeed", label: "Indeed", domains: ["indeed.com"] },
  { key: "linkedin", label: "LinkedIn", domains: ["linkedin.com", "lnkd.in"] },
  { key: "google", label: "Google", domains: [] },
  { key: "google_jobs_apply", label: "Google", domains: [] },
  { key: "facebook", label: "Facebook", domains: ["facebook.com", "fb.com"] },
  { key: "website", label: "Church website", domains: [] },
  { key: "churchstaffing", label: "ChurchStaffing", domains: ["churchstaffing.com"] },
  { key: "ministryjobs", label: "MinistryJobs", domains: ["ministryjobs.com"] },
  { key: "churchjobsnet", label: "ChurchJobs.net", domains: ["churchjobs.net"] },
  { key: "churchjobfinder", label: "ChurchJobFinder", domains: ["churchjobfinder.com", "churchleaders.com"] },
  { key: "churchjobscafe", label: "Church Jobs Cafe", domains: [] },
  { key: "email", label: "Email", domains: [] },
  { key: "illinoisjoblink", label: "Illinois JobLink", domains: ["illinoisjoblink.illinois.gov", "ijl.illinois.gov", "illinoisjoblink.com"] },
  { key: "churchposting", label: "ChurchPosting", domains: ["churchposting.com"] },
  // Short posts from the boards page (./short-posts.ts). "social" was that post's key for a day; links already shared still count.
  { key: "social", label: "Social media", domains: [] },
  { key: "bulletin", label: "Bulletin or newsletter", domains: [] },
  { key: "instagram", label: "Instagram", domains: ["instagram.com"] },
];

export const MAX_SOURCE_LENGTH = 40;

/** Lower case, only `a-z 0-9 - _`, at most 40 characters; empty means no value. */
export function normalizeSource(raw: string | readonly string[] | null | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (typeof value === "string" ? value : "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, MAX_SOURCE_LENGTH);
}

/** The label stored on the application: known key → its label; anything else → `Other (<value>)`; empty → null. */
export function sourceLabel(raw: string | null | undefined): string | null {
  const key = normalizeSource(raw);
  if (!key) return null;
  return KNOWN_SOURCES.find((s) => s.key === key)?.label ?? `Other (${key})`;
}

const hostMatches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
// google.com, google.de, google.co.uk, google.com.au
const GOOGLE_HOST = /(^|\.)google\.(?:[a-z]{2,3}|(?:com?|org|net)\.[a-z]{2})$/;

/** The host of an address, for `sourceFromReferrer`'s `ownHost`; "" when it has none. */
export function hostOf(address: string | null | undefined): string {
  try {
    return address ? new URL(address).hostname.toLowerCase() : "";
  } catch {
    return "";
  }
}

/**
 * Maps a referrer address to a source key, or "" for none (unknown host, empty
 * or unparsable referrer). `ownHost` is the church website's host: a referrer
 * from it (with or without `www.`) counts as `website`. The raw referrer is
 * never kept.
 */
export function sourceFromReferrer(referrer: string | null | undefined, ownHost?: string | null): string {
  if (!referrer) return "";
  let host: string;
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    host = url.hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
  const bare = host.replace(/^www\./, "");
  const own = (ownHost ?? "").toLowerCase().replace(/^www\./, "");
  if (own && bare === own) return "website";
  if (GOOGLE_HOST.test(host)) return "google";
  for (const source of KNOWN_SOURCES) if (source.domains.some((d) => hostMatches(host, d))) return source.key;
  return "";
}
