import type { MetadataRoute } from "next";
import { listJobs } from "@/data/access/public";
import { appOrigin } from "./(apply)/jobs/og/origin";

export const dynamic = "force-dynamic";

/**
 * E12-REQ-11: `/jobs` and each listed job's page, nothing else. Listed roles
 * only (`listJobs`), so no draft, closed or offline role is ever named.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await appOrigin();
  const jobs = await listJobs();
  const newest = jobs.reduce<Date | undefined>((latest, job) => (!latest || job.updatedAt > latest ? job.updatedAt : latest), undefined);
  return [
    { url: `${origin}/jobs`, ...(newest ? { lastModified: newest } : {}) },
    ...jobs.map((job) => ({ url: `${origin}/jobs/${job.id}`, lastModified: job.updatedAt })),
  ];
}
