import type { Metadata } from "next";
import Link from "@/components/controls/link";
import { cookies } from "next/headers";
import { isLinkDead } from "@/data/access";
import { getReviewList, pendingLinkAlive, reviewCredential, reviewId, type ReviewList } from "@/data/access/review";
import { DeadLink } from "../../review-ui";
import { ForgetLink, KeepViewer, NameStep } from "./review-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * `/review/<linkId>` (E03-REQ-26, 27, AD-26): with a valid viewer cookie, the
 * role title and the picked candidates' names; with only a pending cookie,
 * the name step; with neither, "open the link from the email again" (and
 * the link's stale cookies cleared); for a link the database says is dead,
 * the dead-link page. Neither says whether the link exists (T13).
 */
export default async function ReviewListPage({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = await params;
  const store = await cookies();
  const credential = await reviewCredential(linkId, (n) => store.get(n)?.value);
  // Only a real link id gets the cookie-clearing request (never an arbitrary URL path).
  const validLinkId = reviewId(linkId) === linkId;
  if (credential.kind === "none") {
    return (
      <DeadLink noSession>
        {validLinkId ? <ForgetLink linkId={linkId} /> : null}
      </DeadLink>
    );
  }
  if (credential.kind === "pending") {
    if (!(await pendingLinkAlive(linkId))) {
      return (
        <DeadLink>
          {validLinkId ? <ForgetLink linkId={linkId} /> : null}
        </DeadLink>
      );
    }
    return <NameStep linkId={linkId} />;
  }
  let list: ReviewList;
  try {
    list = await getReviewList(credential.actor);
  } catch (error) {
    if (!isLinkDead(error)) throw error;
    return (
      <DeadLink>
        {validLinkId ? <ForgetLink linkId={linkId} /> : null}
      </DeadLink>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <KeepViewer linkId={linkId} />
      <div>
        <p className="eyebrow">Candidates for</p>
        <h1 className="mt-1 text-3xl break-words" data-testid="review-role">
          {list.roleTitle}
        </h1>
      </div>
      {list.candidates.length === 0 ? (
        <p className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="review-empty">
          No candidates are on this link right now.
        </p>
      ) : (
        <ul className="rounded-(--radius-lg) border border-border bg-surface" data-testid="review-candidates">
          {list.candidates.map((c) => (
            <li key={c.applicationId} className="border-b border-border last:border-b-0">
              <Link
                href={`/review/${linkId}/${c.applicationId}`}
                prefetch={false}
                className="flex min-h-12 items-center justify-between gap-3 px-5 py-3 text-base font-bold text-text-muted underline-offset-4"
                data-testid="review-candidate"
              >
                <span className="break-words">{c.name}</span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-text-muted">This page is private to the committee. Please don&apos;t forward the link.</p>
    </section>
  );
}
