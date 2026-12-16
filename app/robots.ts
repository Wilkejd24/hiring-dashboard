import type { MetadataRoute } from "next";
import { appOrigin } from "./(apply)/jobs/og/origin";

/**
 * INV-3 (narrowed, hiring manager 2026-12-16, E12-REQ-10): search engines may
 * crawl `/jobs` (the careers list and each listed job page, which sit under it)
 * and the sitemap, plus the church logo that the JobPosting data names; every other path is disallowed here and sends
 * `X-Robots-Tag: noindex, nofollow` (next.config.ts).
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  return {
    rules: [{ userAgent: "*", allow: ["/jobs", "/sitemap.xml", "/church-logo.png"], disallow: "/" }],
    sitemap: `${await appOrigin()}/sitemap.xml`,
  };
}
