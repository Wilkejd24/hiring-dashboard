import { actorFromSession, isAccessRefused } from "@/data/access";
import { getRolePreview } from "@/data/access/roles";
import { jobMeta, shareImage } from "@/app/(apply)/jobs/og/draw";
import { employmentTypeLabel } from "@/data/hiring/model";
import { getStaffSession } from "@/data/identity/session";

export const dynamic = "force-dynamic";

/**
 * E12-REQ-08: the job's share image for any role status, for the preview card.
 * Same access as the preview page. Never cached by shared caches: it can show a
 * draft's title.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ roleId: string }> }) {
  const staff = await getStaffSession();
  if (!staff) return new Response("Sign in required", { status: 401, headers: { "cache-control": "private, no-store" } });
  const { roleId } = await params;
  try {
    const job = await getRolePreview(actorFromSession(staff), roleId);
    if (!job) return new Response("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });
    return shareImage({ kind: "job", title: job.title, meta: jobMeta({ ...job, typeLabel: employmentTypeLabel(job.employmentType) }) }, "private, no-store");
  } catch (error) {
    if (isAccessRefused(error)) return new Response("Not allowed", { status: 403, headers: { "cache-control": "private, no-store" } });
    throw error;
  }
}
