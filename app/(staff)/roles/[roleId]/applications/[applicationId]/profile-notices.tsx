// The notices a profile can show: archived, the answer to a Confirm link, duplicates, no email, a failed upload.

import Link from "@/components/controls/link";
import type { ApplicationProfile } from "@/data/access/candidates";
import { formatDay } from "@/components/formatting/format";
import { UnarchiveButton } from "../../archive-controls";
import { AddEmailButton } from "./details-edit-button";

/** Story 14.5: what the one-click Confirm link in the "time requested" email says on the profile. */
const REQUEST_NOTICES: Record<string, string> = {
  confirmed: "Confirmed. The invites are sent.",
  confirmed_unread: "Confirmed. The invites are sent. Heads up: an interviewer's calendar couldn't be read.",
  confirmed_busy: "Confirmed. The invites are sent. Heads up: you or an interviewer already has something at that time.",
  request_expired: "That Confirm link has expired. Use the buttons on the interview below.",
  request_gone: "That request was already confirmed, changed or withdrawn. Check the interview below.",
  request_passed: "The requested time has passed. Offer other times below.",
  answer_waiting: "Your answer is saved. It books when everyone has confirmed.",
  answer_backup: "Saved. Everyone is asked about the backup time.",
  answer_reopened: "Saved. The candidate will pick a new time.",
  answer_unbooked: "Everyone confirmed, but it couldn't be booked. A scheduler can confirm it below.",
  request_answered: "An answer for that time is already recorded. Check the interview below.",
  request_wrong_user: "That Confirm link was sent to someone else. Use the buttons on the interview below.",
  request_forbidden: "You can't confirm interviews. Ask the hiring manager.",
  request_failed: "Couldn't confirm. Try the Confirm button on the interview below.",
  request_invalid: "That Confirm link isn't valid. Use the buttons on the interview below.",
};

/** The notices above the header card. */
export function ProfileNotices({
  app,
  first,
  manages,
  archives,
  notice,
  resume,
}: {
  app: ApplicationProfile;
  first: string;
  manages: boolean;
  archives: boolean;
  notice: string | undefined;
  resume: string | undefined;
}) {
  return (
    <>
      {app.archived ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-l-4 border-charcoal bg-alabaster px-3 py-2.5 text-sm"
          data-testid="archived-banner"
        >
          <span>
            <b>Archived.</b> Read-only until you unarchive. {app.person.name} and every application of theirs are hidden from candidate lists,
            search, the roles home and committee links. Archived {formatDay(app.archived.at)}
            {app.archived.byName ? ` by ${app.archived.byName}` : ""}. The purge date is unchanged.
          </span>
          {archives ? <UnarchiveButton applicationId={app.id} name={app.person.name} /> : null}
        </div>
      ) : null}

      {REQUEST_NOTICES[notice ?? ""] ? (
        <div
          role="status"
          className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,var(--tint))] px-3 py-2.5 text-sm"
          data-testid="request-notice"
        >
          {REQUEST_NOTICES[notice ?? ""]}
        </div>
      ) : null}

      {notice === "duplicate" ? (
        <div role="status" className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,var(--tint))] px-3 py-2.5 text-sm" data-testid="duplicate-notice">
          {app.person.name} already has an application for {app.role.title}.
          {resume === "not_attached" ? " The resume wasn't attached. Upload it below if you still need it." : null}
        </div>
      ) : null}

      {app.person.email ? null : (
        <div
          className="flex flex-wrap items-center gap-x-2 rounded-md border border-l-4 border-wheat border-l-(--wheat-deep) bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,var(--tint))] px-3 py-2.5 text-sm"
          data-testid="no-email-warning"
        >
          <span>
            <span aria-hidden="true">⚠ </span>
            <b>No email address.</b> {first} can&apos;t get messages from the dashboard, and we can&apos;t check whether {first} already
            applied for another role.
          </span>
          {manages && !app.archived ? <AddEmailButton /> : null}
        </div>
      )}
    </>
  );
}

export function UploadFailedNotice({ applicationTabHref }: { applicationTabHref: string }) {
  return (
    <div role="alert" className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,var(--tint))] px-3 py-2.5 text-sm" data-testid="upload-failed-notice">
      The resume wasn&apos;t attached. Upload it on the{" "}
      <Link href={applicationTabHref} scroll={false} className="font-semibold underline underline-offset-4">
        Application tab
      </Link>
      .
    </div>
  );
}
