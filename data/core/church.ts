/**
 * E12-REQ-12: the church's public details, for the JobPosting data that Google
 * and job boards read. Given by the hiring manager on 2026-12-16 (one address
 * for every job). Only `hiringOrganization.name` uses the legal name; pages and
 * share images say "Christ Community Church".
 */
export type Church = {
  name: string;
  website: string;
  /** A path under the site's own address; made absolute with the request origin. */
  logoPath: string;
  address: { street: string; locality: string; region: string; postalCode: string; country: string };
};

export const CHURCH: Church = {
  name: "Christ Community Church - RCA",
  website: "https://www.ccconbell.com",
  logoPath: "/church-logo.png",
  address: { street: "13400 Bell Road", locality: "Lemont", region: "IL", postalCode: "60439", country: "US" },
};
