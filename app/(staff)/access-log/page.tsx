import Link from "next/link";
import { listAccessLog, ACCESS_LOG_LIMIT, type AccessLogEntry } from "@/src/access/access-log";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { requireStaffSession } from "@/src/identity/session";
import { listUsers, type UserSummary } from "@/src/access/users";
import { formatDateTime } from "../format";
import { Refused } from "../refused";
import { inputClass } from "../users/fields";

export const dynamic = "force-dynamic";

/** Outcome words for the badge; the stored values stay lowercase. */
const OUTCOME_WORD: Record<AccessLogEntry["outcome"], string> = { allowed: "Allowed", refused: "Refused" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

export default async function AccessLogPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string | string[]; record?: string | string[] }>;
}) {
  const params = await searchParams;
  const userId = one(params.user);
  const recordId = one(params.record);
  const actor = actorFromSession(await requireStaffSession());

  let entries: AccessLogEntry[];
  let users: UserSummary[];
  try {
    entries = await listAccessLog(actor, { userId, recordId });
    users = await listUsers(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="eyebrow">Admin</p>
        <h1 className="text-3xl">Access log</h1>
        <p className="text-base">
          Every sign-in, read and change, and every refusal, newest first. Shows the latest {ACCESS_LOG_LIMIT}{" "}
          matching events. Events cannot be edited or deleted.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-4 rounded-md border border-alabaster bg-white p-6" role="search" aria-label="Filter the access log">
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
        <button type="submit" className="rounded-md bg-terracotta px-5 py-2.5 text-base font-bold text-white hover:bg-terracotta-hover">
          Filter
        </button>
        {userId || recordId ? (
          <Link href="/access-log" className="py-2.5 text-sm font-semibold underline underline-offset-4">
            Clear filters
          </Link>
        ) : null}
      </form>

      {entries.length === 0 ? (
        <p className="text-base" data-testid="access-log-empty">
          No events match.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-alabaster bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Access log events, newest first</caption>
            <thead className="bg-alabaster/50">
              <tr>
                {["Time (Central)", "Who", "Action", "Outcome", "Record", "Details"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-2 text-[13px] font-semibold text-espresso">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-alabaster align-top" data-testid="access-log-row">
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums">
                    <time dateTime={e.occurredAt.toISOString()}>{formatDateTime(e.occurredAt)}</time>
                  </td>
                  <td className="px-4 py-2">
                    {e.actor ? (
                      <Link href={`/access-log?user=${e.actor.id}`} className="underline underline-offset-4" title={e.actor.email}>
                        {e.actor.name}
                      </Link>
                    ) : e.details.actor === "system" ? (
                      <span>System</span>
                    ) : e.details.actor === "public" ? (
                      <span>Public form</span>
                    ) : e.details.actor === "link" ? (
                      <span>Share link</span>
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
                        e.outcome === "allowed" ? "bg-alabaster text-charcoal" : "border-2 border-clay bg-white text-charcoal"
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
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RecordCell({ entry }: { entry: AccessLogEntry }) {
  if (!entry.recordId) return <span className="text-xs font-semibold">{entry.recordType}</span>;
  return (
    <span className="flex flex-col gap-1">
      {entry.recordType === "user" && entry.recordName ? (
        <Link href={`/users/${entry.recordId}`} className="underline underline-offset-4">
          {entry.recordName}
        </Link>
      ) : (
        <span className="text-xs font-semibold">{entry.recordType}</span>
      )}
      <Link
        href={`/access-log?record=${encodeURIComponent(entry.recordId)}`}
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
