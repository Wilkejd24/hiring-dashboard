import type { Metadata } from "next";
import Link from "@/components/controls/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isLinkDead } from "@/data/access";
import { getReviewCandidate, REVIEW_CANDIDATE_NOT_FOUND, reviewCredential, reviewId, type ReviewCandidate } from "@/data/access/review";
import { WRITEUP_PART_LABELS, writeupParts } from "@/data/hiring/model";
import { VideoList } from "@/components/candidate/video-list";
import { DeadLink, reviewTitle } from "../../../review-ui";
import { ForgetLink, KeepViewer, ReviewDocuments } from "../review-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * `/review/<linkId>/<applicationId>` (E03-REQ-27..30): the candidate's name,
 * the role title, the writeup, the videos they linked to and the documents; nothing else. An
 * application not shown on the link gets the same "not available" as an
 * unknown one (T6); a dead link the dead-link page.
 */
export default async function ReviewCandidatePage({ params }: { params: Promise<{ linkId: string; applicationId: string }> }) {
  const { linkId, applicationId } = await params;
  const store = await cookies();
  const credential = await reviewCredential(linkId, (n) => store.get(n)?.value);
  // Only a real link id gets the cookie-clearing request (never an arbitrary URL path).
  const validLinkId = reviewId(linkId) === linkId;
  if (credential.kind === "pending") redirect(`/review/${linkId}`);
  if (credential.kind === "none") {
    return (
      <DeadLink noSession>
        {validLinkId ? <ForgetLink linkId={linkId} /> : null}
      </DeadLink>
    );
  }
  let candidate: ReviewCandidate | null;
  try {
    candidate = await getReviewCandidate(credential.actor, applicationId);
  } catch (error) {
    if (!isLinkDead(error)) throw error;
    return (
      <DeadLink>
        {validLinkId ? <ForgetLink linkId={linkId} /> : null}
      </DeadLink>
    );
  }
  const back = (
    <p className="eyebrow">
      <Link href={`/review/${linkId}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
        ‹ All candidates
      </Link>
    </p>
  );
  if (!candidate) {
    return (
      <section className="flex flex-col gap-3" data-testid="review-not-found">
        {back}
        <h2 className={reviewTitle}>Not available</h2>
        <p>{REVIEW_CANDIDATE_NOT_FOUND}</p>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <KeepViewer linkId={linkId} />
      {back}
      <div>
        <p className="eyebrow" data-testid="review-role">
          {candidate.roleTitle}
        </p>
        <h1 className="mt-1 text-3xl break-words" data-testid="review-name">
          {candidate.name}
        </h1>
      </div>
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="review-writeup">
        <h4 className="m-0">Writeup</h4>
        {candidate.writeup ? (
          writeupParts.map((part) => (
            <section key={part} className="mt-3">
              <h5 className="eyebrow m-0">{WRITEUP_PART_LABELS[part]}</h5>
              <p className="m-0 mt-1 whitespace-pre-wrap break-words text-base" data-testid={`review-writeup-${part}`}>
                {candidate.writeup![part] || <span className="text-text-muted">Nothing written.</span>}
              </p>
            </section>
          ))
        ) : (
          <p className="mt-2 text-[15px] text-text-muted">No writeup yet.</p>
        )}
      </div>
      {candidate.videos.length > 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="review-videos">
          <h4 className="m-0">Videos</h4>
          {candidate.videos.map((q) => (
            <section key={q.questionId} className="mt-3">
              <h5 className="eyebrow m-0 break-words">{q.label}</h5>
              <VideoList videos={q.videos} />
            </section>
          ))}
        </div>
      ) : null}
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5">
        <h4 className="m-0">Documents</h4>
        <ReviewDocuments linkId={linkId} documents={candidate.documents} />
      </div>
    </section>
  );
}
