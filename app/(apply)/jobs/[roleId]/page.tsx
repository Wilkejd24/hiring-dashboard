import Link from "next/link";
import { getJob, NOT_TAKING_APPLICATIONS, TURNSTILE_ACTION, turnstileSiteKey } from "@/src/access/public";
import { HIRING_PROCESS } from "@/src/hiring/model";
import { ApplyForm } from "./apply-form";
import { StickyApply } from "./sticky-apply";

export const dynamic = "force-dynamic";

export const metadata = { title: "Apply · Christ Community Church" };

/**
 * The apply page (E04-REQ-03..07, 14): the role's description, "What happens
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
      <section className="flex flex-col gap-4" data-testid="not-taking-applications">
        <h1 className="brand-headline">Jobs</h1>
        <p className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card">{NOT_TAKING_APPLICATIONS}</p>
        <Link href="/jobs" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          See open positions
        </Link>
      </section>
    );
  }

  return (
    <article className="flex flex-col gap-6 max-[759px]:pb-20">
      <div>
        <p className="eyebrow">
          <Link href="/jobs" className="inline-flex min-h-11 items-center underline underline-offset-4">
            All jobs
          </Link>
        </p>
        <h1 className="brand-headline break-words">{job.title}</h1>
      </div>
      <p className="whitespace-pre-wrap break-words" data-testid="job-description">
        {job.publicDescription}
      </p>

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

      <section id="apply-form" className="scroll-mt-4 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby="apply-title">
        <h2 id="apply-title" className="text-xl">
          Apply
        </h2>
        <ApplyForm
          roleId={job.id}
          roleTitle={job.title}
          formQuestions={job.formQuestions}
          siteKey={turnstileSiteKey()}
          turnstileAction={TURNSTILE_ACTION}
        />
      </section>
      <StickyApply targetId="apply-form" />
    </article>
  );
}
