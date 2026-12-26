import Link from "@/components/controls/link";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getRecordsPage, type RecordsPage } from "@/data/access/records";
import { HIRED_EXEMPT_FROM_PURGE, KEPT_HIRED_LABEL } from "@/data/hiring/retention";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { formatDay, formatDayTime, formatPurgeDay } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { ExportSystemLink } from "../../records/export-link";
import { ReleaseHoldButton } from "@/components/records/hold-controls";

export const dynamic = "force-dynamic";

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

const th = "px-4 py-2 text-[13px] font-semibold text-text-muted";

/**
 * Records (story 6.6, E06-REQ-01, 02, 07, 15): the retention period, when the
 * purge starts, the active legal holds, and the applications whose purge date
 * is within the notice window or already past, and the last daily purge run
 * (story 6.7, counts only). `record.manage` only.
 */
export default async function RecordsPageView() {
  const staff = await requireStaffSession();
  const now = new Date();
  let page: RecordsPage;
  try {
    page = await getRecordsPage(actorFromSession(staff), now);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="m-0">Records and holds</h2>
        <p className="text-base">How long applicant records are kept, the legal holds that pause that, and what is due to be purged soon.</p>
      </div>

      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="retention-settings">
        <h4>Retention</h4>
        <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-base max-[759px]:grid-cols-1 max-[759px]:gap-y-0.5 max-[759px]:[&>dd]:mb-2.5">
          <dt className="eyebrow self-center">Retention period</dt>
          <dd data-testid="retention-period">
            {page.period.label}
            {page.period.confirmed ? null : <> — {page.period.pendingNote}</>}
          </dd>
          <dt className="eyebrow self-center">Purge starts</dt>
          <dd data-testid="purge-starts-on">{formatPurgeDay(page.purgeStartsOn)}</dd>
          {HIRED_EXEMPT_FROM_PURGE ? (
            <>
              <dt className="eyebrow self-center">Hired candidates</dt>
              <dd data-testid="kept-hired">
                {KEPT_HIRED_LABEL} — {plural(page.keptHiredCount, "application")}, no purge date
              </dd>
            </>
          ) : null}
          <dt className="eyebrow self-center">Last purge</dt>
          <dd data-testid="last-purge">
            {page.purge.lastRun ? (
              <>
                {formatDayTime(page.purge.lastRun.finishedAt, now)} — {plural(page.purge.lastRun.applicationsPurged, "application")} purged
                {page.purge.lastRun.applicationsFailed > 0 ? (
                  <span className="block" data-testid="purge-failed">
                    {page.purge.lastRun.applicationsFailed} couldn&apos;t be purged; they&apos;ll be tried again in {page.purge.retryDays} days.
                  </span>
                ) : null}
                {page.purge.lastRun.applicationsSkipped > 0 ? (
                  <span className="block" data-testid="purge-skipped">
                    {page.purge.lastRun.applicationsSkipped} left alone because a legal hold or a change came in during the run.
                  </span>
                ) : null}
              </>
            ) : (
              "Not run yet. The purge runs once a day."
            )}
          </dd>
          <dt className="eyebrow self-center">Files waiting to be deleted</dt>
          <dd data-testid="files-pending">{page.purge.filesPending}</dd>
        </dl>
        <p className="mt-3 text-sm text-text-muted">
          The clock starts when a role is marked Filled or Closed (imported applications: their decision date). Reopening a role
          stops it. Nothing is purged before the purge start date.
        </p>
      </div>

      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="export-help">
        <h4>Export</h4>
        <p className="mt-2 text-base">
          To take a candidate&apos;s record out of the dashboard, open their profile and choose <b>Download record (ZIP)</b> in the
          Records card. The ZIP holds every application of the candidate, across all roles, with its history, notes, writeup,
          committee feedback, votes, messages, steps, assessments, checklist and legal holds in <code>record.json</code>, and every document under its own
          name. Each export is recorded in the access log.
        </p>
        {can(staff, "record.export_all") ? (
          <div className="mt-3 flex flex-wrap items-center gap-3" data-testid="export-system-help">
            <ExportSystemLink />
            <span className="text-sm text-text-muted">
              Admins only: every role, template and staff user, and one folder per candidate, the same as a single export.
            </span>
          </div>
        ) : null}
      </div>

      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="active-holds">
        <h4>Active legal holds</h4>
        {page.holds.length === 0 ? (
          <EmptyState icon={<Inbox size={20} />} title="No legal holds. Place one from a candidate's profile or a role's Setup tab." data-testid="no-holds" />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Active legal holds, newest first</caption>
              <thead className="bg-surface-subtle">
                <tr>
                  {["On hold", "Reason", "Placed by", "Since", ""].map((h, i) => (
                    <th key={i} scope="col" className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.holds.map((h) => (
                  <tr key={h.id} className="border-t border-border align-top" data-testid="hold-row">
                    <td className="px-4 py-2">
                      <span className="text-xs font-semibold text-text-muted">{h.scope === "person" ? "Candidate" : "Role"}</span>
                      <br />
                      {h.scope === "role" && h.roleId ? (
                        <Link href={`/roles/${h.roleId}`} className="font-semibold underline underline-offset-4">
                          {h.roleTitle}
                        </Link>
                      ) : h.newestApplication ? (
                        <Link
                          href={`/roles/${h.newestApplication.roleId}/applications/${h.newestApplication.applicationId}`}
                          className="font-semibold underline underline-offset-4"
                        >
                          {h.personName}
                        </Link>
                      ) : (
                        <b>{h.personName}</b>
                      )}
                    </td>
                    <td className="max-w-md whitespace-pre-wrap break-words px-4 py-2" data-testid="hold-reason">
                      {h.reason}
                    </td>
                    <td className="px-4 py-2">{h.placedByName}</td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">{formatDay(h.placedAt, now)}</td>
                    <td className="px-4 py-2 text-right">
                      <ReleaseHoldButton holdId={h.id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="due-list">
        <h4>Due for purge in the next {page.noticeDays} days</h4>
        <p className="mt-1 text-sm text-text-muted">
          Includes dates already past. Applications under a legal hold are left out. Export a record or place a hold before its date
          to keep it.
        </p>
        {page.due.length === 0 ? (
          <EmptyState icon={<Inbox size={20} />} title={`Nothing is due for purge in the next ${page.noticeDays} days.`} data-testid="no-due" />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Applications due for purge, soonest first</caption>
              <thead className="bg-surface-subtle">
                <tr>
                  {["Candidate", "Role", "Purge date"].map((h) => (
                    <th key={h} scope="col" className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.due.map((d) => (
                  <tr key={d.applicationId} className="border-t border-border" data-testid="due-row">
                    <td className="px-4 py-2">
                      <Link href={`/roles/${d.roleId}/applications/${d.applicationId}`} className="font-semibold underline underline-offset-4">
                        {d.personName}
                      </Link>
                    </td>
                    <td className="px-4 py-2">{d.roleTitle}</td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums" data-testid="due-date">
                      {formatPurgeDay(d.purgeOn)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <SavedMessage />
    </section>
  );
}
