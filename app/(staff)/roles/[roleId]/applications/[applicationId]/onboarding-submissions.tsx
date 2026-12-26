import { formatPhone } from "@/data/core/phone";
import type { Actor } from "@/data/access";
import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import { getSubmissions } from "@/data/access/new-hire-tasks";
import { errorFields } from "@/data/core/log";
import { formatDayTime } from "@/components/formatting/format";

/**
 * E08-REQ-44 (story 8.6): what the new hire submitted, for users with `onboarding.manage` only. A server component:
 * opening the details is recorded as `onboarding.details.viewed` (ids only). Everyone else gets nothing here and
 * sees only that a task is Done on the onboarding page. Details are never put in a URL, a title or an attribute.
 */
export async function OnboardingSubmissions({ actor, applicationId, documentsHref }: { actor: Actor; applicationId: string; documentsHref: string | null }) {
  let submissions: Awaited<ReturnType<typeof getSubmissions>>;
  try {
    submissions = await getSubmissions(actor, applicationId);
  } catch (error) {
    console.error("onboarding_submissions.failed", errorFields(error));
    return <p role="alert" className="rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card" data-testid="onboarding-submissions-error">The new hire&apos;s submissions can&apos;t be shown right now. Reload the page to try again.</p>;
  }
  if (!submissions || (!submissions.details && submissions.uploads.length === 0 && submissions.acknowledged.length === 0)) return null;
  const d = submissions.details?.values ?? null;
  return (
    <Card as="section" title="From the new hire" aria-label="From the new hire" data-testid="onboarding-submissions">
      {submissions.details ? (
        <div className="mt-3" data-testid="submitted-details">
          <p className="text-sm text-text-muted">Details sent {formatDayTime(submissions.details.updatedAt)}</p>
          {d ? (
            <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
              {d.preferredName ? (
                <>
                  <dt className="text-sm text-text-muted">Preferred name</dt>
                  <dd className="break-words">{d.preferredName}</dd>
                </>
              ) : null}
              <dt className="text-sm text-text-muted">Mailing address</dt>
              <dd className="break-words" data-testid="submitted-address">
                {d.address.line1}
                {d.address.line2 ? `, ${d.address.line2}` : ""}
                <br />
                {d.address.city}, {d.address.region} {d.address.postalCode}
              </dd>
              <dt className="text-sm text-text-muted">Emergency contact</dt>
              <dd className="break-words" data-testid="submitted-contact">
                {d.emergency.name} ({d.emergency.relationship}) · {formatPhone(d.emergency.phone)}
              </dd>
            </dl>
          ) : (
            <p className="mt-2">These details can&apos;t be shown. Ask the new hire to send them again.</p>
          )}
        </div>
      ) : null}
      {submissions.acknowledged.length > 0 ? (
        <p className="mt-3" data-testid="submitted-acknowledged">
          Read and acknowledged: {submissions.acknowledged.length} {submissions.acknowledged.length === 1 ? "document" : "documents"}, most recently {formatDayTime(submissions.acknowledged[submissions.acknowledged.length - 1].acknowledgedAt)}.
        </p>
      ) : null}
      {submissions.uploads.length > 0 ? (
        <p className="mt-3" data-testid="submitted-uploads">
          Uploaded: {submissions.uploads.map((u) => u.fileName).join(", ")}.{" "}
          {documentsHref ? (
            <>
              <Link href={documentsHref} className="underline underline-offset-4">See their documents</Link>.
            </>
          ) : null}
        </p>
      ) : null}
    </Card>
  );
}
