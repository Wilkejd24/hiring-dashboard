import type { Metadata } from "next";
import Link from "@/components/controls/link";
import { notFound } from "next/navigation";
import { getJob, TURNSTILE_ACTION, turnstileSiteKey } from "@/data/access/public";
import { ChevronLeft } from "@/components/icons/icons";
import { ApplyForm } from "../apply-form";

export const dynamic = "force-dynamic";

/** Story 15.1: never indexed (only the posting is); no link card of its own. */
export async function generateMetadata({ params }: { params: Promise<{ roleId: string }> }): Promise<Metadata> {
  const { roleId } = await params;
  const job = await getJob(roleId);
  return { title: job ? `Apply: ${job.title} · Christ Community Church` : "Job · Christ Community Church", robots: { index: false, follow: false } };
}

/**
 * Story 15.1: the application on its own page, reached from the posting's
 * Apply. The job title and a link back to the posting at the top, then the
 * form: contact details, resume and cover letter or CV, the role's
 * questions, the assessments, Submit. An unlisted role is a 404, like the
 * posting.
 */
export default async function ApplicationPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const job = await getJob(roleId);
  if (!job) notFound();
  return (
    <article className="flex flex-col gap-5" data-testid="application-page">
      <div className="flex flex-col gap-2">
        <Link
          href={`/jobs/${job.id}`}
          className="inline-flex min-h-11 w-fit items-center gap-1 font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4"
        >
          <ChevronLeft size={16} />
          Back to the job
        </Link>
        <p className="text-[13px] font-semibold text-accent-soft-text">Apply for</p>
        <h1 className="brand-headline break-words">{job.title}</h1>
        <p className="text-sm text-text-muted">Fields marked * are required.</p>
      </div>
      <div className="max-w-3xl">
        <ApplyForm roleId={job.id} roleTitle={job.title} formQuestions={job.formQuestions} siteKey={turnstileSiteKey()} turnstileAction={TURNSTILE_ACTION} />
      </div>
    </article>
  );
}
