import { actorFromSession, isAccessRefused } from "@/data/access";
import { getComparison, type Comparison } from "@/data/access/compare";
import { recommendationLabel, RATING_LABELS } from "@/data/hiring/scorecard-text";
import Link from "@/components/controls/link";
import { link } from "@/components/controls/styles";
import { formatDay } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { VideoList } from "@/components/candidate/video-list";
import { requireStaffSession } from "@/data/identity/session";
import { OutcomeBadge, RatingBadge } from "@/components/candidate/badges";
import { OverviewAssessments } from "../overview-assessments";
import { NotAvailable } from "../role-header";
import { CompareColumns, type CompareSection } from "./compare-columns";
import { CompareFiles } from "./compare-files";

const NOT_COMPARABLE = "Pick two to four candidates from this role's list, then Compare.";
const NOTES_SHOWN = 3;

const none = (text: string) => <p className="m-0 text-sm text-text-muted">{text}</p>;

type Candidate = Comparison["candidates"][number];

/** One candidate's scorecards, each as its interviewer wrote it. */
function Scorecards({ candidate }: { candidate: Candidate }) {
  if (candidate.scorecards.length === 0) return none("No scorecards");
  return (
    <div className="flex flex-col gap-3 text-sm">
      {candidate.scorecards.map(({ interviewId, view }) => (
        <div key={interviewId} className="flex flex-col gap-2" data-testid="compare-interview">
          <p className="m-0 text-text-muted">
            {view.submitted} of {view.expected} in
            {view.missing.length > 0 ? ` · still to come: ${view.missing.join(", ")}` : ""}
          </p>
          {view.hidden ? <p className="m-0 text-text-muted">Submit yours to see the others.</p> : null}
          {view.cards.map((c) => (
            <div key={c.userId} data-testid="compare-scorecard">
              <p className="m-0 break-words font-semibold">
                {c.name}: {recommendationLabel(c.recommendation)}
              </p>
              <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
                {c.ratings.map((r) => (
                  <div key={r.item} className="contents">
                    <dt className="break-words text-text-muted">{r.item}</dt>
                    <dd className="m-0">{r.rating ? RATING_LABELS[r.rating - 1] : "Not rated"}</dd>
                  </div>
                ))}
              </dl>
              {c.comment ? <p className="m-0 mt-1 whitespace-pre-wrap break-words">{c.comment}</p> : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Two to four candidates side by side (one at a time on a phone). The address carries only ids. */
export default async function ComparePage({ params, searchParams }: { params: Promise<{ roleId: string }>; searchParams: Promise<{ ids?: string | string[] }> }) {
  const { roleId } = await params;
  const { ids } = await searchParams;
  const staff = await requireStaffSession();
  let comparison: Comparison | null;
  try {
    comparison = await getComparison(actorFromSession(staff), roleId, typeof ids === "string" ? ids.split(",") : []);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!comparison) return <NotAvailable message={NOT_COMPARABLE} />;
  const { candidates, questions, roleTitle } = comparison;
  const profile = (id: string) => `/roles/${roleId}/applications/${id}`;

  const sections: CompareSection[] = [
    {
      id: "glance",
      title: "Rating and stage",
      rows: [
        {
          id: "glance",
          cells: candidates.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
              <RatingBadge rating={c.rating} />
              <span data-testid="compare-stage">{c.stageName}</span>
              {c.outcome ? <OutcomeBadge outcome={c.outcome} /> : null}
            </div>
          )),
        },
      ],
    },
    {
      id: "resume",
      title: "Resume",
      rows: [
        {
          id: "resume",
          cells: candidates.map((c) => (c.documents.length > 0 ? <CompareFiles key={c.id} documents={c.documents} applicantName={c.name} /> : <div key={c.id}>{none("No resume")}</div>)),
        },
      ],
    },
    {
      id: "answers",
      title: "Application answers",
      rows: questions.map((q, i) => ({
        id: q.id,
        heading: q.group !== questions[i - 1]?.group ? q.group : undefined,
        label: q.label,
        cells: q.answers.map((answer, at) =>
          q.videos[at]?.length ? (
            <VideoList key={at} videos={q.videos[at]!} />
          ) : answer ? (
            <p key={at} className="m-0 whitespace-pre-wrap break-words text-[15px]">
              {answer}
            </p>
          ) : (
            <div key={at}>{none(answer === null ? "Not asked" : "No answer")}</div>
          ),
        ),
      })),
    },
    {
      id: "assessments",
      title: "Assessments",
      rows: [
        {
          id: "assessments",
          cells: candidates.map((c) => (c.assessments.length > 0 ? <OverviewAssessments key={c.id} results={c.assessments} applicantName={c.name} bare /> : <div key={c.id}>{none("No results")}</div>)),
        },
      ],
    },
    { id: "scorecards", title: "Interview scorecards", rows: [{ id: "scorecards", cells: candidates.map((c) => <Scorecards key={c.id} candidate={c} />) }] },
    {
      id: "notes",
      title: "Recent notes",
      rows: [
        {
          id: "notes",
          cells: candidates.map((c) => (
            <div key={c.id} className="flex flex-col gap-2 text-sm">
              {c.notes.length === 0 ? none("No notes") : null}
              {c.notes.slice(0, NOTES_SHOWN).map((n) => (
                <div key={n.id} data-testid="compare-note">
                  <p className="m-0 text-text-muted">
                    {n.authorName} · {formatDay(n.createdAt)}
                  </p>
                  <p className="m-0 whitespace-pre-wrap break-words">{n.body}</p>
                </div>
              ))}
              {c.notes.length > NOTES_SHOWN ? (
                <Link href={profile(c.id)} className={link}>
                  {c.notes.length - NOTES_SHOWN} more on the profile
                </Link>
              ) : null}
            </div>
          )),
        },
      ],
    },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-3" data-testid="compare">
      <div>
        <Link href={`/roles/${roleId}`} className={link}>
          Back to {roleTitle}
        </Link>
        <h1 className="m-0 mt-1">Compare</h1>
      </div>
      <CompareColumns candidates={candidates.map((c) => ({ id: c.id, name: c.name, href: profile(c.id) }))} sections={sections.filter((s) => s.rows.length > 0)} />
    </section>
  );
}
