import { getJob, listJobs } from "@/data/access/public";
import { employmentTypeLabel } from "@/data/hiring/model";
import { jobMeta, shareImage } from "../../og/draw";

export const dynamic = "force-dynamic";

/**
 * E12-REQ-08: one listed job's share image, at `/jobs/<id>/opengraph-image`. An
 * unknown, Draft or offline role gets the list image, so no draft title can
 * leak (INV-3).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const job = await getJob(roleId);
  if (!job) return shareImage({ kind: "list", count: (await listJobs()).length });
  return shareImage({ kind: "job", title: job.title, meta: jobMeta({ ...job, typeLabel: employmentTypeLabel(job.employmentType) }) });
}
