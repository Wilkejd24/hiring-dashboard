import { listJobs } from "@/data/access/public";
import { shareImage } from "../og/draw";

export const dynamic = "force-dynamic";

/**
 * E12-REQ-08: the careers list's share image ("Join our team", the count), at
 * the plain `/jobs/opengraph-image` address that the page metadata names.
 */
export async function GET() {
  const jobs = await listJobs();
  return shareImage({ kind: "list", count: jobs.length });
}
