import type { Actor } from "@/src/access";
import { getSubmissions } from "@/src/access/new-hire-tasks";
import { errorFields } from "@/src/core/log";
import { formatDayTime } from "../../../../format";

/**
 * E08-REQ-44 (story 8.6): what the new hire submitted, for users with `onboarding.manage` only. A server component:
 * opening the details is recorded as `onboarding.details.viewed` (ids only). Everyone else gets nothing here and
 * sees only that a task is Done in the Onboarding section. Details are never put in a URL, a title or an attribute.
 */
export async function OnboardingSubmissions({ actor, applicationId }: { actor: Actor; applicationId: string }) {
  let submissions: Awaited<ReturnType<typeof getSubmissions>>;
  try {
    submissions = await getSubmissions(actor, applicationId);
  } catch (error) {
    console.error("onboarding_submissions.failed", errorFields(error));
    return <p role="alert" className="rounded-lg border border-alabaster bg-white p-4" data-testid="onboarding-submissions-error">The new hire&apos;s submissions can&apos;t be shown right now. Reload the page to try again.</p>;
  }
  if (!submissions || (!submissions.details && submissions.uploads.length === 0 && submissions.acknowledged.length === 0)) return null;
  const d = submissions.details?.values ?? null;
  return (
    <section className="rounded-lg border border-alabaster bg-white p-4" aria-labelledby="new-hire-submissions-title" data-testid="onboarding-submissions">
      <h3 id="new-hire-submissions-title" className="text-lg font-bold">
        From the new hire
      </h3>
      {submissions.details ? (
        <div className="mt-3" data-testid="submitted-details">
          <p className="text-sm text-[#6d6a66]">Details sent {formatDayTime(submissions.details.updatedAt)}</p>
          {d ? (
            <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
              {d.preferredName ? (
                <>
                  <dt className="text-sm text-[#6d6a66]">Preferred name</dt>
                  <dd className="break-words">{d.preferredName}</dd>
                </>
              ) : null}
              <dt className="text-sm text-[#6d6a66]">Mailing address</dt>
              <dd className="break-words" data-testid="submitted-address">
                {d.address.line1}
                {d.address.line2 ? `, ${d.address.line2}` : ""}
                <br />
                {d.address.city}, {d.address.region} {d.address.postalCode}
              </dd>
              <dt className="text-sm text-[#6d6a66]">Emergency contact</dt>
              <dd className="break-words" data-testid="submitted-contact">
                {d.emergency.name} ({d.emergency.relationship}) · {d.emergency.phone}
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
          Uploaded: {submissions.uploads.map((u) => u.fileName).join(", ")}. See the Documents tab.
        </p>
      ) : null}
    </section>
  );
}
