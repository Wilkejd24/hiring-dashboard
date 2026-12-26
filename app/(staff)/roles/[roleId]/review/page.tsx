import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { button } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getApplication } from "@/data/access/candidates";
import { listDocuments } from "@/data/access/documents";
import { listMessageTemplates } from "@/data/access/messages";
import { getRoleList } from "@/data/access/roles";
import { reviewQueue } from "@/data/hiring/review-queue";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { formatDay, timeAgo } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { Answers } from "../applications/[applicationId]/steps-card";
import { OverviewAssessments } from "../applications/[applicationId]/overview-assessments";
import { NotAvailable } from "../role-header";
import { ReviewActions } from "./review-actions";
import { ReviewName } from "./review-name";
import { ReviewPanels } from "./review-panels";
import { ReviewRating } from "./review-rating";
import { ReviewResume } from "./review-resume";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/**
 * Story 18.2: a role's new applicants (the "New" rule: first stage, no rating or note) one at a time. A GET only shows:
 * the person on screen is the only one whose profile and resume are read and logged.
 */
export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ roleId: string }>;
  searchParams: Promise<{ a?: string | string[]; n?: string | string[]; done?: string | string[] }>;
}) {
  const { roleId } = await params;
  const search = await searchParams;
  const staff = await requireStaffSession();
  if (!can(staff, "candidate.manage")) return <Refused />;
  const actor = actorFromSession(staff);
  let list: Awaited<ReturnType<typeof getRoleList>>;
  try {
    list = await getRoleList(actor, roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!list) return <NotAvailable message="This role isn't available." />;

  const base = `/roles/${list.role.id}/review`;
  const board = `/roles/${list.role.id}?view=board`;
  const live = list.role.status === "open" || list.role.status === "on_hold";
  const at = one(search.a) ?? null;
  const position = Math.max(1, Math.floor(Number(one(search.n))) || 1);
  const queue = reviewQueue(list.applications, (r) => live && Boolean(list!.needsYou[r.id]?.some((x) => x.key === "new")), at);

  if (one(search.done) || (!at && queue.waiting.length === 0)) {
    const left = queue.waiting.length;
    return (
      <section className="flex flex-col items-start gap-4" data-testid="review-done">
        <p className="eyebrow">{list.role.title} · New applicants</p>
        <h1 className="m-0">{left === 0 ? "No new applicants left" : "That’s the end of the list"}</h1>
        <p className="m-0 text-text-muted">
          {left === 0 ? "Everyone has been moved, declined, rated or noted." : `${people(left)} you skipped ${left === 1 ? "is" : "are"} still new.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href={board} className={button({ variant: "primary" })}>
            Open the board
          </Link>
          {left > 0 ? (
            <Link href={base} prefetch={false} className={button({ variant: "secondary" })}>
              Go through them
            </Link>
          ) : null}
          <Link href="/today" className={button({ variant: "secondary" })}>
            Back to Today
          </Link>
        </div>
      </section>
    );
  }
  if (!at) redirect(`${base}?a=${queue.waiting[0]!.id}&n=1`);
  if (!queue.current) redirect(base);

  const app = await getApplication(actor, queue.current.id, list.role.id);
  if (!app) redirect(base);
  const sends = can(staff, "message.send") && !app.archived;
  const [documents, templates] = await Promise.all([listDocuments(actor, app.id), sends ? listMessageTemplates(actor) : Promise.resolve([])]);

  const stageIndex = app.roleStages.findIndex((s) => s.id === app.stage.stageId);
  const nextStage = stageIndex === 0 ? (app.roleStages[1] ?? null) : null;
  // Back after a decision, or someone else got there first: say so, and offer only the way on.
  const decided = app.archived
    ? "Archived"
    : app.outcome === "declined"
      ? "Already declined"
      : app.outcome
        ? "No longer open"
        : stageIndex !== 0
          ? `Already moved to ${app.roleStages[stageIndex]?.name ?? "another stage"}`
          : null;
  const moves = can(staff, "application.move") && !app.archived;
  const profile = `/roles/${list.role.id}/applications/${app.id}`;
  const questionnaires = app.steps
    .filter((v) => v.step.kind === "questionnaire")
    .map((v) => ({ title: v.step.title, id: v.step.id, live: v.submissions.find((s) => s.supersededAt === null) ?? null }))
    .filter((q) => q.live && q.live.answers.length > 0);
  const assessments = app.assessments.filter((r) => r.supersededAt === null);

  const block = (title: string | null, children: ReactNode, key?: string) => (
    <div key={key} className="px-5 py-3.5 max-[759px]:px-4">
      {title ? <p className="m-0 text-sm text-text-muted">{title}</p> : null}
      {children}
    </div>
  );

  return (
    <section className="flex flex-col gap-4 max-[759px]:pb-[calc(8.5rem+var(--tabbar-h))]" data-testid="review">
      <SavedMessage />
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow m-0">
            <Link href={`/roles/${list.role.id}`} className="text-text-muted no-underline hover:underline max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center">
              {list.role.title}
            </Link>{" "}
            · New applicants
          </p>
          <ReviewName key={app.id} name={app.person.name} />
          <p className="m-0 break-words text-text-muted">
            Applied {timeAgo(app.createdAt)}
            {app.person.email ? ` · ${app.person.email}` : ""} ·{" "}
            <Link href={profile} prefetch={false} className="font-semibold">
              Full profile
            </Link>
          </p>
        </div>
        <p className="m-0 shrink-0 font-semibold tabular-nums text-text-muted" data-testid="review-position">
          {position} of {position + queue.remaining}
        </p>
      </header>

      <ReviewPanels
        key={app.id}
        resume={<ReviewResume documents={documents} applicantName={app.person.name} />}
        answers={
          <div className="divide-y divide-divider">
            {app.formAnswers?.length ? block(null, <Answers answers={app.formAnswers} testId="review-form-answers" />) : null}
            {questionnaires.map((q) => block(q.title, <Answers answers={q.live!.answers} testId="review-questionnaire" />, q.id))}
            {assessments.length ? block("Assessments", <OverviewAssessments results={app.assessments} applicantName={app.person.name} bare />) : null}
            {!app.formAnswers?.length && !questionnaires.length && !assessments.length ? block(null, <p className="m-0 text-text-muted">No answers yet.</p>) : null}
            {app.notes.length
              ? block(
                  "Notes",
                  <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="review-notes">
                    {app.notes.map((n) => (
                      <li key={n.id}>
                        <span className="block whitespace-pre-wrap break-words">{n.body}</span>
                        <span className="block text-sm text-text-muted">
                          {n.authorName} · {formatDay(n.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>,
                )
              : null}
            {can(staff, "rating.set") && !app.archived ? block("Your rating", <ReviewRating applicationId={app.id} rating={app.rating} />) : null}
          </div>
        }
      />

      <ReviewActions
        key={`actions-${app.id}`}
        candidate={{ applicationId: app.id, name: app.person.name, firstName: app.person.name.trim().split(/\s+/)[0] ?? app.person.name, stageText: app.roleStages[stageIndex]?.name ?? "" }}
        fromStageId={app.stage.stageId}
        nextStage={moves ? nextStage : null}
        declines={moves}
        notes={can(staff, "note.write_own") && !app.archived}
        people={app.mentionable}
        tell={{ canSend: sends, email: app.person.email, templates }}
        decided={decided}
        nextHref={queue.next ? `${base}?a=${queue.next.id}&n=${position + 1}` : `${base}?done=1`}
      />
    </section>
  );
}
