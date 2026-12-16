import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { APPLICANT_COOKIE, getApplicantPage } from "@/src/access/applicant";
import { HIRING_PROCESS } from "@/src/hiring/model";
import { formatDay } from "../../(staff)/format";
import { ExpiredContent } from "./expired-content";
import { getWelcomeTasks } from "@/src/access/new-hire-tasks";
import { Welcome } from "./welcome";
import { WelcomeTaskList } from "./welcome-tasks/task-list";
import { ClearDrafts } from "./clear-drafts";
import { QuestionnaireForm } from "./questionnaire-form";
import { AssessmentsStepForm, VideoForm } from "./step-forms";
import { PickTime } from "./pick-time";
import { ApplicantInterviews } from "./interview";

/** E04-UJ-2: how each step reads for the applicant. */
const STATE_LABELS = { waiting: "Waiting for the church", to_do: "To do", sent: "Sent" } as const;
const STATE_STYLES = {
  waiting: "bg-neutral-bg text-neutral-text",
  to_do: "bg-accent-chip-bg text-accent-chip-text",
  sent: "bg-success-bg text-success-text",
} as const;

export const dynamic = "force-dynamic";

export const metadata = { title: "Your application · Christ Community Church", robots: { index: false, follow: false } };

/**
 * The applicant's own page (E04-REQ-17, 20, 21): the one application the
 * `hd_applicant` cookie's link opens (INV-8): its role, the hiring process,
 * when it was sent, its steps (story 4.3: state, the questionnaire while To do,
 * the answers sent; story 4.4: the intro video and assessments forms and what
 * was sent) and the names of the applicant's own documents. Never a
 * stage, rating, note, history entry or staff name. A closed application says
 * so with no reason. With no cookie it shows the "link again" form; a cookie
 * whose link no longer works goes through `/my/forget` (cleared) to `/my/expired`.
 */
export default async function MyPage() {
  const token = (await cookies()).get(APPLICANT_COOKIE)?.value;
  const ip = (await headers()).get("cf-connecting-ip")?.trim() || null;
  const page = await getApplicantPage(token, { ip });
  // A cookie whose link no longer works is removed, so later visits are not refused and recorded again.
  if (page.state === "refused") redirect("/my/forget");
  if (page.state !== "ok") return <ExpiredContent reason="none" />;
  const { view } = page;
  // Epic 8 (AD-E8-7): a Hired application with onboarding gets the welcome view; the server decides it from the application alone.
  if (view.welcome) {
    // Story 8.6: the new hire's own tasks, each linking to its screen.
    const tasks = await getWelcomeTasks(token, { ip });
    return (
      <>
        <ClearDrafts />
        <Welcome welcome={view.welcome} taskList={tasks.state === "ok" && tasks.tasks.length > 0 ? <WelcomeTaskList tasks={tasks.tasks} /> : null} />
      </>
    );
  }

  return (
    <article className="flex flex-col gap-6" data-testid="applicant-page">
      <div>
        <p className="eyebrow">Your application</p>
        <h1 className="break-words text-3xl" data-testid="applicant-role">
          {view.roleTitle}
        </h1>
        <p className="mt-2 tabular-nums" data-testid="applicant-submitted">
          You applied <time dateTime={view.submittedAt.toISOString()}>{formatDay(view.submittedAt)}</time>
        </p>
      </div>

      {view.closed ? <ClearDrafts /> : null}
      {view.closed ? (
        <p className="rounded-(--radius-lg) border border-l-4 border-border border-l-text-muted bg-surface p-5 font-semibold" data-testid="applicant-closed">
          This application is closed.
        </p>
      ) : null}

      {view.closed ? null : <PickTime />}
      <ApplicantInterviews interviews={view.interviews} />

      {view.steps.length > 0 ? (
        <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby="steps-title" data-testid="applicant-steps">
          <h2 id="steps-title" className="text-xl">
            Your steps
          </h2>
          <ol className="mt-3 flex list-none flex-col gap-4 p-0">
            {view.steps.map((step, i) => (
              <li key={step.id} className="border-t border-border pt-4 first:border-t-0 first:pt-0" data-testid="applicant-step">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words text-lg">
                    <span className="tabular-nums text-text-muted">{i + 1}.</span> {step.title}
                  </h3>
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE_STYLES[step.state]}`} data-testid="applicant-step-state">
                    {STATE_LABELS[step.state]}
                  </span>
                </div>
                {step.instructions ? <p className="mt-1 whitespace-pre-wrap break-words">{step.instructions}</p> : null}
                {step.state === "to_do" && step.kind === "questionnaire" && !view.closed ? (
                  <QuestionnaireForm applicationId={view.applicationId} stepId={step.id} questions={step.questions} />
                ) : null}
                {step.state === "to_do" && step.kind === "intro_video" && !view.closed ? <VideoForm applicationId={view.applicationId} stepId={step.id} /> : null}
                {step.state === "to_do" && step.kind === "assessments" && !view.closed ? (
                  <AssessmentsStepForm applicationId={view.applicationId} stepId={step.id} />
                ) : null}
                {step.state === "sent" ? (
                  <div className="mt-2" data-testid="applicant-step-answers">
                    {step.completedAt ? (
                      <p className="text-sm tabular-nums text-text-muted">
                        Sent <time dateTime={step.completedAt.toISOString()}>{formatDay(step.completedAt)}</time>
                      </p>
                    ) : null}
                    <dl className="mt-2 flex flex-col gap-3">
                      {step.answers.map((a) => (
                        <div key={a.questionId}>
                          <dt className="text-sm font-semibold">{a.label}</dt>
                          <dd className="whitespace-pre-wrap break-words">{a.answer || <span className="text-text-muted">No answer</span>}</dd>
                        </div>
                      ))}
                      {step.video ? (
                        <>
                          <div>
                            <dt className="text-sm font-semibold">Video link</dt>
                            <dd className="break-all">
                              <a href={step.video.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                                {step.video.url}
                              </a>
                            </dd>
                          </div>
                          {step.video.note ? (
                            <div>
                              <dt className="text-sm font-semibold">Note</dt>
                              <dd className="whitespace-pre-wrap break-words">{step.video.note}</dd>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                      {step.results.map((r, i) => (
                        <div key={i}>
                          <dt className="text-sm font-semibold">{r.title}</dt>
                          <dd className="whitespace-pre-wrap break-words">
                            {r.summary || (r.notes ? null : <span className="text-text-muted">{r.hasFile ? "File sent" : "—"}</span>)}
                            {r.notes ? <span className="block">{r.notes}</span> : null}
                            {r.hasFile && (r.summary || r.notes) ? <span className="block text-sm text-text-muted">File sent</span> : null}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby="documents-title" data-testid="applicant-documents">
        <h2 id="documents-title" className="text-xl">
          What you sent
        </h2>
        {view.documents.length === 0 ? (
          <p className="mt-2">No files.</p>
        ) : (
          <ul className="mt-3 flex list-none flex-col gap-2 p-0">
            {view.documents.map((d, i) => (
              <li key={i} className="break-words">
                {d.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="applicant-process">
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
            <h2 id="process-title" className="text-xl">
              The hiring process
            </h2>
            <span className="font-semibold underline underline-offset-4">
              <span className="group-open:hidden">Show</span>
              <span className="hidden group-open:inline">Hide</span>
            </span>
          </summary>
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
        </details>
      </section>

      <p className="text-sm text-text-muted">This page is personal. Don&apos;t share its link.</p>
    </article>
  );
}
