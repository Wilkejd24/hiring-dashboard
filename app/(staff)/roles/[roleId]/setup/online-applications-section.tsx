/** The top of the Application step: whether the role is listed, the job listing form or its read-only view, and the preview link. */
import Link from "@/components/controls/link";
import { JobMarkdown } from "@/components/display/markdown";
import type { RolePage } from "@/data/access/roles";
import { publicHref } from "@/data/core/addresses";
import { churchDate } from "@/data/core/church-date";
import { CARD_PHOTOS } from "@/data/hiring/card-photos";
import { applyByPassed, employmentTypeLabel, formatDate, formatPay, isListed, roleStatusLabel } from "@/data/hiring/model";
import { profilePath } from "@/data/hiring/profile-link";
import { OnlineApplicationsForm } from "./online-applications-form";

export function OnlineApplicationsSection({
  role,
  editable,
  roleSavedAt,
  suggestions,
  writtenHook,
}: {
  role: RolePage["role"];
  editable: boolean;
  roleSavedAt: number;
  suggestions: RolePage["listingSuggestions"];
  writtenHook: string | null;
}) {
  return (
    <div data-testid="online-applications">
      <p className="mb-3 text-sm" data-testid="listing-status">
        {isListed(role, churchDate(new Date())) ? (
          <>
            Listed on the{" "}
            <Link href={publicHref(`/jobs/${role.id}`)} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
              public jobs page
            </Link>
            . New applications come in as Applied.
          </>
        ) : applyByPassed(role, churchDate(new Date())) ? (
          "Not listed: the apply-by date has passed."
        ) : role.takesApplications ? (
          `Not listed: the role is ${roleStatusLabel(role.status)}. It is listed only while Open.`
        ) : (
          "Not listed. Turn on online applications to list the role on the public jobs page while it is Open."
        )}
      </p>
      {editable ? (
        <OnlineApplicationsForm
          roleSavedAt={roleSavedAt}
          profileLink={publicHref(profilePath(role.id))}
          role={{
            id: role.id,
            publicDescription: role.publicDescription,
            takesApplications: role.takesApplications,
            department: role.department,
            location: role.location,
            employmentType: role.employmentType,
            listingHook: role.listingHook,
            cardPhoto: role.cardPhoto,
            applyBy: role.applyBy,
            payMin: role.payMin,
            payMax: role.payMax,
            payUnit: role.payUnit,
            profileFile: role.profileFile,
          }}
          suggestions={suggestions}
          writtenHook={writtenHook}
        />
      ) : (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-base" data-testid="online-applications-readonly">
          <dt className="eyebrow">Take applications online</dt>
          <dd>{role.takesApplications ? "Yes" : "No"}</dd>
          <dt className="eyebrow">Department</dt>
          <dd>{role.department ?? <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">Location</dt>
          <dd>{role.location ?? <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">Employment type</dt>
          <dd>{employmentTypeLabel(role.employmentType) ?? <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">One-line hook</dt>
          <dd className="min-w-0 break-words">{role.listingHook ?? <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">Card photo</dt>
          <dd>{CARD_PHOTOS.find((c) => c.key === role.cardPhoto)?.label ?? <span className="text-text-muted">Chosen for you</span>}</dd>
          <dt className="eyebrow">Apply by</dt>
          <dd>{formatDate(role.applyBy) ?? <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">Pay</dt>
          <dd>{formatPay({ min: role.payMin, max: role.payMax, unit: role.payUnit }) ?? <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">Candidate profile</dt>
          <dd className="min-w-0 break-words">{role.profileFile ? publicHref(profilePath(role.id)) : <span className="text-text-muted">Not set</span>}</dd>
          <dt className="eyebrow">Public description</dt>
          <dd className="min-w-0">{role.publicDescription ? <JobMarkdown source={role.publicDescription} /> : <span className="text-text-muted">None</span>}</dd>
        </dl>
      )}
      <p className="mt-3 text-sm">
        <Link href={publicHref(`/jobs/${role.id}`)} target="_blank" rel="noreferrer" className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4" data-testid="preview-job-page">
          Preview the public job page
        </Link>
        <span className="text-text-muted"> (it shows applicants the page once the role is Open and takes applications)</span>
      </p>
    </div>
  );
}
