import { Fragment } from "react";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { button as buttonClass } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import { listAccessLogPage, ACCESS_LOG_PAGE_SIZE, type AccessLogEntry } from "@/data/access/access-log";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { requireStaffSession } from "@/data/identity/session";
import { listUsers, type UserSummary } from "@/data/access/users";
import { CHURCH_TIME_ZONE, formatDay, formatTime } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { input as inputClass } from "@/components/controls/styles";

export const dynamic = "force-dynamic";

/** Outcome words for the badge; the stored values stay lowercase. */
const OUTCOME_WORD: Record<AccessLogEntry["outcome"], string> = { allowed: "Allowed", refused: "Refused" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

export default async function AccessLogPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string | string[]; record?: string | string[]; page?: string | string[] }>;
}) {
  const params = await searchParams;
  const userId = one(params.user);
  const recordId = one(params.record);
  const pageNo = Math.max(1, Math.floor(Number(one(params.page))) || 1);
  const actor = actorFromSession(await requireStaffSession());

  let entries: AccessLogEntry[];
  let hasMore: boolean;
  let users: UserSummary[];
  try {
    ({ entries, hasMore } = await listAccessLogPage(actor, { userId, recordId }, pageNo));
    users = await listUsers(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }

  const now = new Date();
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: CHURCH_TIME_ZONE });
  const days: { key: string; label: string; entries: AccessLogEntry[] }[] = [];
  for (const e of entries) {
    const key = dayKey.format(e.occurredAt);
    const last = days.at(-1);
    if (last?.key === key) last.entries.push(e);
    else days.push({ key, label: formatDay(e.occurredAt, now), entries: [e] });
  }
  const pageHref = (n: number) => {
    const q = new URLSearchParams();
    if (userId) q.set("user", userId);
    if (recordId) q.set("record", recordId);
    if (n > 1) q.set("page", String(n));
    const qs = q.toString();
    return `/settings/access-log${qs ? `?${qs}` : ""}`;
  };

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1>Access log</h1>
        <p className="text-base">
          Every sign-in, read and change, and every refusal, newest first. {ACCESS_LOG_PAGE_SIZE} events a page. Events
          cannot be edited or deleted.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-4 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" role="search" aria-label="Filter the access log">
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-user" className="eyebrow">
            Done by
          </label>
          <select id="filter-user" name="user" defaultValue={userId ?? ""} className={inputClass}>
            <option value="">Anyone</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filter-record" className="eyebrow">
            Record id
          </label>
          <input id="filter-record" name="record" type="text" defaultValue={recordId ?? ""} className={`${inputClass} w-80 max-w-full text-sm tabular-nums`} />
        </div>
        <button type="submit" className={buttonClass()}>
          Filter
        </button>
        {userId || recordId ? (
          <Link href="/settings/access-log" className="py-2.5 text-sm font-semibold underline underline-offset-4">
            Clear filters
          </Link>
        ) : null}
      </form>

      {entries.length === 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
          <EmptyState icon={<Inbox size={20} />} title="No events match." data-testid="access-log-empty" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-(--radius-lg) border border-border bg-surface shadow-card">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Access log events, newest first</caption>
            <thead className="bg-surface-subtle">
              <tr>
                {["Time (Central)", "Who", "Action", "Outcome", "Record", "Details"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-2 text-[13px] font-semibold text-text-muted">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <Fragment key={day.key}>
                  <tr data-testid="access-log-day" className="border-t border-border bg-surface-subtle">
                    <th colSpan={6} scope="colgroup" className="px-4 py-2 text-[13px] font-semibold text-text-muted">
                      {day.label}
                    </th>
                  </tr>
                  {day.entries.map((e) => (
                  <tr key={e.id} className="border-t border-border align-top" data-testid="access-log-row">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">
                      <time dateTime={e.occurredAt.toISOString()}>{formatTime(e.occurredAt)}</time>
                    </td>
                    <td className="px-4 py-2">
                      {e.actor ? (
                        <Link href={`/settings/access-log?user=${e.actor.id}`} className="underline underline-offset-4" title={e.actor.email}>
                          {e.actor.name}
                        </Link>
                      ) : e.details.actor === "system" ? (
                        <span>System</span>
                      ) : e.details.actor === "public" ? (
                        <span>Public form</span>
                      ) : e.details.actor === "link" ? (
                        <span>Committee link</span>
                      ) : e.details.actor === "applicant" ? (
                        <span>Applicant link</span>
                      ) : (
                        <span>Not signed in</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-xs font-semibold" data-testid="access-log-action">
                      {e.action}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold ${
                          e.outcome === "allowed" ? "bg-surface-sunken text-text" : "border-2 border-border-strong bg-surface text-text"
                        }`}
                        data-testid="access-log-outcome"
                      >
                        {OUTCOME_WORD[e.outcome]}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <RecordCell entry={e} />
                    </td>
                    <td className="px-4 py-2 text-xs font-semibold">{describeDetails(e.details)}</td>
                  </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageNo > 1 || hasMore ? (
        <nav aria-label="Access log pages" className="flex items-center gap-4 text-sm font-semibold" data-testid="access-log-pager">
          {pageNo > 1 ? (
            <Link href={pageHref(pageNo - 1)} className="underline underline-offset-4">
              ← Newer
            </Link>
          ) : null}
          <span>Page {pageNo}</span>
          {hasMore ? (
            <Link href={pageHref(pageNo + 1)} className="underline underline-offset-4">
              Older →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

function RecordCell({ entry }: { entry: AccessLogEntry }) {
  if (!entry.recordId) return <span className="text-xs font-semibold">{entry.recordType}</span>;
  return (
    <span className="flex flex-col gap-1">
      {entry.recordType === "user" && entry.recordName ? (
        <Link href={`/settings/users/${entry.recordId}`} className="underline underline-offset-4">
          {entry.recordName}
        </Link>
      ) : (
        <span className="text-xs font-semibold">{entry.recordType}</span>
      )}
      <Link
        href={`/settings/access-log?record=${encodeURIComponent(entry.recordId)}`}
        className="text-xs font-semibold tabular-nums underline underline-offset-4"
        aria-label={`Events for record ${entry.recordId}`}
      >
        {entry.recordId.slice(0, 8)}…
      </Link>
    </span>
  );
}

function describeValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** One readable line per detail: reasons, emails, filters and from/to changes. */
function describeDetails(details: Record<string, unknown>): React.ReactNode {
  const lines: string[] = [];
  const { from, to, ...rest } = details as { from?: Record<string, unknown>; to?: Record<string, unknown> };
  if (from && to && typeof from === "object" && typeof to === "object") {
    for (const key of Object.keys(to)) lines.push(`${key}: ${describeValue(from[key])} → ${describeValue(to[key])}`);
  }
  for (const [key, value] of Object.entries(rest)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const inner = Object.entries(value as Record<string, unknown>);
      if (inner.length === 0) continue;
      lines.push(`${key}: ${inner.map(([k, v]) => `${k}=${describeValue(v)}`).join(", ")}`);
    } else {
      lines.push(`${key}: ${describeValue(value)}`);
    }
  }
  return lines.length ? (
    <ul className="flex flex-col gap-0.5">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  ) : null;
}
