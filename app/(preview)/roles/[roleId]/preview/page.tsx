import type { Metadata } from "next";
import Link from "@/components/controls/link";
import ApplyLayout from "@/app/(apply)/layout";
import JobsLayout from "@/app/(apply)/jobs/layout";
import { JobPosting } from "@/app/(apply)/jobs/[roleId]/job-posting";
import { appOrigin } from "@/app/(apply)/jobs/og/origin";
import { RoleStatusBadge } from "@/app/(staff)/roles/badges";
import { Refused } from "@/components/display/refused";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getRolePreview } from "@/data/access/roles";
import { linkDescription } from "@/data/hiring/description";
import { requireStaffSession } from "@/data/identity/session";
import { button } from "@/components/controls/styles";

export const dynamic = "force-dynamic";

// INV-3: noindex comes from next.config.ts; the title never carries a draft's name.
export const metadata: Metadata = { title: "Preview · Christ Community Church" };

/**
 * E12-REQ-06: "Preview listing". The job page as applicants will see it, for
 * staff, in any role status, with the apply form switched off, a dark banner
 * above the church header and the link card below. No staff shell.
 */
export default async function PreviewPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const staff = await requireStaffSession();
  let job;
  try {
    job = await getRolePreview(actorFromSession(staff), roleId);
  } catch (error) {
    if (isAccessRefused(error)) {
      return (
        <ApplyLayout>
          <JobsLayout>
            <Refused />
          </JobsLayout>
        </ApplyLayout>
      );
    }
    throw error;
  }
  if (!job) {
    return (
      <ApplyLayout>
        <JobsLayout>
          <section className="flex flex-col gap-4" data-testid="not-available">
            <h1 className="brand-headline">Not available</h1>
            <p className="text-base">This role isn&apos;t available.</p>
            <Link href="/roles" className={`${button({ variant: "secondary" })} w-fit min-h-11`}>
              Back to Roles
            </Link>
          </section>
        </JobsLayout>
      </ApplyLayout>
    );
  }

  const origin = await appOrigin();
  const description = linkDescription(job);
  return (
    <ApplyLayout>
      <div role="region" aria-label="Preview" className="bg-text text-white" data-testid="preview-banner">
        <div className="mx-auto flex min-h-[52px] max-w-[960px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 min-[760px]:px-8">
          <b>Preview</b>
          <RoleStatusBadge status={job.status} />
          <span className="text-sm">Only staff can see this page. Applying is turned off.</span>
          {job.listed ? null : (
            <span className="basis-full text-sm opacity-90" data-testid="not-published">
              Not published yet: the public link shows &ldquo;not taking applications&rdquo; until the role is Open and takes applications online.
            </span>
          )}
          <Link
            href={`/roles/${job.id}/setup`}
            className="inline-flex min-h-11 items-center rounded-(--radius) border border-white/45 px-3.5 text-sm font-semibold text-white no-underline hover:bg-white/10 hover:no-underline min-[760px]:ml-auto"
          >
            Back to setup
          </Link>
        </div>
      </div>
      <JobsLayout>
        <JobPosting job={job} preview />
        <section className="mt-6 max-w-[640px] rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby="share-title" data-testid="share-card-section">
          <h2 id="share-title" className="text-xl">
            When you share the link
          </h2>
          <p className="mb-3.5 mt-1 text-sm text-text-muted">Texts, email and social posts show a card like this once the role is open.</p>
          <div className="max-w-[360px] overflow-hidden rounded-[18px] border border-border bg-surface shadow-card" data-testid="share-card">
            {/* eslint-disable-next-line @next/next/no-img-element -- a staff-only route, drawn per request */}
            <img src={`/roles/${job.id}/preview/share-image`} alt="" width={1200} height={630} className="block h-auto w-full bg-bg-public" />
            <div className="px-3.5 pb-3 pt-2.5">
              <div className="text-xs text-text-muted">{new URL(origin).host}</div>
              <div className="mt-0.5 break-words text-sm font-[650]">{job.title} · Christ Community Church</div>
              <div className="mt-0.5 break-words text-[13px] text-text-muted">{description}</div>
            </div>
          </div>
        </section>
      </JobsLayout>
    </ApplyLayout>
  );
}
