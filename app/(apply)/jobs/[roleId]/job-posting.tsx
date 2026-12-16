import Link from "next/link";
import { JobMarkdown } from "@/app/ui/markdown";
import { turnstileSiteKey, TURNSTILE_ACTION } from "@/src/access/public";
import type { PublicRoleDetail } from "@/src/hiring/intake";
import { employmentTypeLabel, formatApplyBy, formatDate, formatPay, HIRING_PROCESS } from "@/src/hiring/model";
import { ChevronLeft, Clock, MapPin } from "@/app/ui/icons";
import { button } from "@/app/ui/styles";
import { ApplyForm } from "./apply-form";
import { ApplyLink } from "./apply-link";
import { ShareJob } from "./share-job";
import { StickyApply } from "./sticky-apply";

/**
 * E12-REQ-06: the listed job's page body, shared by `/jobs/<id>` and the staff
 * preview. With `preview`, the apply form is inert: no Turnstile, no request.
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
          <ApplyLink id="apply-top" targetId="apply-form" className={applyButton} />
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
          </section>

          <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="hiring-process" aria-labelledby="process-title">
        <h2 id="process-title" className="text-xl">
          How it works
        </h2>
        <p className="mt-2" data-testid="how-it-works">
          {HIRING_PROCESS.map((step) => step.title).join(" → ")}. We email you right away to confirm we have your application.
        </p>
        <details className="group mt-3" data-testid="all-steps">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">
            <span className="group-open:hidden">See all steps</span>
            <span className="hidden group-open:inline">Hide steps</span>
          </summary>
          <h3 className="mt-3 text-lg">What happens next</h3>
        <ol className="mt-3 flex list-none flex-col gap-3 p-0">
          {HIRING_PROCESS.map((step, i) => (
            <li key={step.title} className="grid grid-cols-[2rem_1fr] gap-2">
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-full bg-neutral-bg text-sm font-semibold tabular-nums text-text-muted"
              >
                {i + 1}
              </span>
              <span>
                <b>{step.title}.</b> {step.detail}
              </span>
            </li>
          ))}
        </ol>
        {job.steps.length > 0 ? (
          <div className="mt-5" data-testid="role-steps">
            <h3 className="text-lg">Steps for this role</h3>
            <p className="mt-1">After you apply, we may ask you to complete these steps on your own application page, in this order:</p>
            <ol className="mt-3 flex list-none flex-col gap-3 p-0">
              {job.steps.map((step, i) => (
                <li key={step.id} className="grid grid-cols-[2rem_1fr] gap-2" data-testid="role-step">
                  <span
                    aria-hidden="true"
                    className="flex size-7 items-center justify-center rounded-full border border-border bg-surface text-sm font-semibold tabular-nums text-text-muted"
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 break-words">
                    <b>{step.title}</b>
                    {step.instructions ? <span className="mt-0.5 block whitespace-pre-wrap text-[15px]">{step.instructions}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        </details>
      </section>

          <section id="apply-form" className={`scroll-mt-4 ${card}`} aria-labelledby="apply-title">
            <h2 id="apply-title" className="text-xl">
              Apply for this job
            </h2>
            <p className="mt-1 text-sm text-text-muted">Fields marked * are required.</p>
            <ApplyForm
              roleId={job.id}
              roleTitle={job.title}
              formQuestions={job.formQuestions}
              siteKey={preview ? null : turnstileSiteKey()}
              turnstileAction={TURNSTILE_ACTION}
              inert={preview}
            />
          </section>
        </div>

        <aside aria-label="Job summary" className={`${card} hidden min-[760px]:sticky min-[760px]:top-6 min-[760px]:block`} data-testid="job-summary">
          <ApplyLink targetId="apply-form" className={applyButton} />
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
      <StickyApply targetId="apply-form" topLinkId="apply-top" />
    </article>
  );
}
