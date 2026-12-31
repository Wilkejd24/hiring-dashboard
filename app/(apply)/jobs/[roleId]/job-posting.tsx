import Link from "@/components/controls/link";
import { JobMarkdown } from "@/components/display/markdown";
import { TURNSTILE_ACTION } from "@/data/access/public";
import type { PublicRoleDetail } from "@/data/hiring/public-roles";
import { profilePath } from "@/data/hiring/profile-link";
import { employmentTypeLabel, formatApplyBy, formatDate, formatPay } from "@/data/hiring/model";
import { ChevronLeft, Clock, MapPin } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { ApplyForm } from "./apply-form";
import { ApplyLink } from "./apply-link";
import { ShareJob } from "./share-job";
import { StickyApply } from "./sticky-apply";

/**
 * E12-REQ-06, story 15.1: the listed job's posting, shared by `/jobs/<id>` and
 * the staff preview. The form is on its own page (`/jobs/<id>/apply`); Apply
 * goes there. The steps information is no longer shown to applicants. With
 * `preview`, the form is shown below, inert: no Turnstile, no request.
 */
export function JobPosting({ job, preview = false }: { job: PublicRoleDetail; preview?: boolean }) {
  const type = employmentTypeLabel(job.employmentType);
  const pay = formatPay({ min: job.payMin, max: job.payMax, unit: job.payUnit });
  const applyBy = formatApplyBy(job.applyBy);
  const card = "rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card";
  const applyButton = `${button({ variant: "primary" })} min-h-11 w-full text-base`;

  return (
    <article className="flex flex-col gap-6 max-[759px]:pb-20">
      <div className="flex flex-col gap-2">
        <Link href="/jobs" className="inline-flex min-h-11 w-fit items-center gap-1 font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
          <ChevronLeft size={16} />
          All jobs
        </Link>
        {job.department ? <p className="text-[13px] font-semibold text-accent-soft-text">{job.department}</p> : null}
        <h1 className="brand-headline break-words">{job.title}</h1>
        {job.location || type || pay || applyBy ? (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted" data-testid="job-meta">
            {job.location ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} className="shrink-0 text-text-faint" />
                {job.location}
              </span>
            ) : null}
            {type ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} className="shrink-0 text-text-faint" />
                {type}
              </span>
            ) : null}
            {pay ? <span data-testid="job-meta-pay">{pay}</span> : null}
            {applyBy ? <span data-testid="job-meta-apply-by">{applyBy}</span> : null}
          </p>
        ) : null}
        <div className="mt-2 min-[760px]:hidden">
          <ApplyLink id="apply-top" roleId={job.id} className={applyButton} preview={preview} redirectOldLinks={!preview} />
          {preview ? null : <ShareJob roleId={job.id} title={job.title} className="mt-2" />}
        </div>
      </div>

      <div className="grid items-start gap-6 min-[760px]:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className={card} aria-labelledby="about-title">
            <h2 id="about-title" className="text-xl">
              About this role
            </h2>
            <div className="mt-2 break-words" data-testid="job-description">
              <JobMarkdown source={job.publicDescription ?? ""} />
            </div>
            {job.hasProfile && preview ? <p className="mt-4 font-semibold text-text-muted">Read the full candidate profile (works once the role is listed)</p> : null}
            {job.hasProfile && !preview ? (
              <p className="mt-4">
                <a
                  href={profilePath(job.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4"
                  data-testid="job-profile-link"
                >
                  Read the full candidate profile
                </a>
              </p>
            ) : null}
          </section>

          {preview ? (
            // E12-REQ-06: staff see the application page's form too, switched off.
            <section id="preview-apply" className={`scroll-mt-4 ${card}`} aria-labelledby="apply-title" data-testid="preview-apply">
              <h2 id="apply-title" className="text-xl">
                The application form
              </h2>
              <p className="mt-1 text-sm text-text-muted">Applicants see this on its own page after they choose Apply.</p>
              <div className="mt-4">
                <ApplyForm roleId={job.id} roleTitle={job.title} formQuestions={job.formQuestions} siteKey={null} turnstileAction={TURNSTILE_ACTION} inert />
              </div>
            </section>
          ) : null}
        </div>

        <aside aria-label="Job summary" className={`${card} hidden min-[760px]:sticky min-[760px]:top-6 min-[760px]:block`} data-testid="job-summary">
          <ApplyLink roleId={job.id} className={applyButton} preview={preview} />
          {preview ? null : <ShareJob roleId={job.id} title={job.title} className="mt-2" />}
          {job.department || job.location || type || pay || applyBy ? (
            <dl className="mt-4 grid gap-3 text-sm">
              {job.department ? (
                <div>
                  <dt className="eyebrow">Department</dt>
                  <dd className="break-words">{job.department}</dd>
                </div>
              ) : null}
              {job.location ? (
                <div>
                  <dt className="eyebrow">Location</dt>
                  <dd className="break-words">{job.location}</dd>
                </div>
              ) : null}
              {type ? (
                <div>
                  <dt className="eyebrow">Type</dt>
                  <dd>{type}</dd>
                </div>
              ) : null}
              {pay ? (
                <div>
                  <dt className="eyebrow">Pay</dt>
                  <dd data-testid="job-summary-pay">{pay}</dd>
                </div>
              ) : null}
              {applyBy ? (
                <div>
                  <dt className="eyebrow">Apply by</dt>
                  <dd data-testid="job-summary-apply-by">{formatDate(job.applyBy)}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </aside>
      </div>
      {preview ? null : <StickyApply roleId={job.id} topLinkId="apply-top" />}
    </article>
  );
}
