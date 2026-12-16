import Link from "next/link";
import { JobMarkdown } from "@/app/ui/markdown";
import { getJob, NOT_TAKING_APPLICATIONS, TURNSTILE_ACTION, turnstileSiteKey } from "@/src/access/public";
import { employmentTypeLabel, HIRING_PROCESS } from "@/src/hiring/model";
import { BriefcaseBusiness, ChevronLeft, Clock, MapPin } from "@/app/ui/icons";
import { button } from "@/app/ui/styles";
import { ApplyForm } from "./apply-form";
import { ApplyLink } from "./apply-link";
import { StickyApply } from "./sticky-apply";

export const dynamic = "force-dynamic";

export const metadata = { title: "Job · Christ Community Church" };

/**
 * E11-REQ-09: the job page, in the careers format (all of the story-17 and
 * 4.x behaviour below is unchanged). The apply page (E04-REQ-03..07, 14): the role's description, "What happens
 * next" with the role's own candidate steps in order (INV-4, E04-REQ-04), then
 * the form with the role's own questions and the privacy notice above Submit. A role
 * that is unknown, Draft, not Open or offline shows only "not taking
 * applications", with no form. Story 17 (E07-REQ-108..110): the description,
 * a short "How it works" with "See all steps" (the full process and the role's
 * steps stay on the page before Submit), then the form; below 760px a fixed
 * Apply button jumps to the form.
 */
export default async function ApplyPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const job = await getJob(roleId);
  if (!job) {
    return (
      <section className="flex flex-col gap-5" data-testid="not-taking-applications" aria-labelledby="closed-title">
        <h1 id="closed-title" className="brand-headline">
          Join our team
        </h1>
        <div className="flex flex-col items-center gap-1 rounded-(--radius-lg) border border-border bg-surface px-5 py-10 text-center shadow-card">
          <BriefcaseBusiness size={24} className="mb-1 text-text-muted" />
          <p className="text-base font-semibold">{NOT_TAKING_APPLICATIONS}</p>
          <p className="text-sm text-text-muted">New roles are posted on our careers page first.</p>
          <Link href="/jobs" className={`${button({ variant: "secondary" })} mt-4 min-h-11`}>
            See open positions
          </Link>
        </div>
      </section>
    );
  }

  const type = employmentTypeLabel(job.employmentType);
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
        {job.location || type ? (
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
          </p>
        ) : null}
        <div className="mt-2 min-[760px]:hidden">
          <ApplyLink id="apply-top" targetId="apply-form" className={applyButton} />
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
              siteKey={turnstileSiteKey()}
              turnstileAction={TURNSTILE_ACTION}
            />
          </section>
        </div>

        <aside aria-label="Job summary" className={`${card} hidden min-[760px]:sticky min-[760px]:top-6 min-[760px]:block`} data-testid="job-summary">
          <ApplyLink targetId="apply-form" className={applyButton} />
          {job.department || job.location || type ? (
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
            </dl>
          ) : null}
        </aside>
      </div>
      <StickyApply targetId="apply-form" topLinkId="apply-top" />
    </article>
  );
}
