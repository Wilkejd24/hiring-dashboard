import Link from "@/components/controls/link";
import type { ApplicationProfile } from "@/data/access/candidates";
import { KEPT_HIRED_LABEL } from "@/data/hiring/retention";
import { formatDay, formatUtcDay } from "@/components/formatting/format";
import { PlaceHoldButton, ReleaseHoldButton } from "@/components/records/hold-controls";

/**
 * Story 6.6 (E06-REQ-06..09): this application's purge date, or that a legal
 * hold covers it. Users with `record.manage` see hold reasons and place or
 * release the candidate's hold; a role hold is released on the role's Setup tab.
 * Story 6.8: the ZIP download is a ⋯ More item (story 8); this panel opens from "Records and legal hold".
 */
export function RecordsCard({
  records,
  person,
  roleId,
  canManage,
}: {
  records: ApplicationProfile["records"];
  person: { id: string; name: string };
  roleId: string;
  canManage: boolean;
}) {
  const { retention, holds } = records;
  const personHold = holds.find((h) => h.scope === "person") ?? null;
  return (
    <div data-testid="records-card">
      <p className="mt-2 text-base" data-testid="records-status">
        {holds.length > 0 ? (
          <b>On legal hold</b>
        ) : retention.kind === "dated" ? (
          <>
            Kept until <b className="tabular-nums">{formatUtcDay(retention.purgeOn)}</b>
          </>
        ) : retention.kind === "kept_hired" ? (
          <b data-testid="records-kept-hired">{KEPT_HIRED_LABEL}</b>
        ) : retention.kind === "role_open" ? (
          "Kept while the role is open"
        ) : (
          "No purge date: no decision yet"
        )}
      </p>
      {holds.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {holds.map((h) => (
            <li key={h.id} className="rounded-md bg-alabaster/50 px-3 py-2" data-testid="records-hold">
              <span className="font-semibold">{h.scope === "person" ? "Candidate hold" : "Role hold"}</span>
              <span className="text-text-muted">
                {" "}
                · placed {formatDay(h.placedAt)} by {h.placedByName}
              </span>
              {h.reason !== null ? (
                <p className="mt-1 whitespace-pre-wrap break-words" data-testid="records-hold-reason">
                  {h.reason}
                </p>
              ) : null}
              {canManage && h.scope === "role" ? (
                <p className="mt-1">
                  <Link href={`/roles/${roleId}/setup`} className="underline underline-offset-4">
                    Release it on the role&apos;s Setup tab
                  </Link>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-text-muted">
          {retention.kind === "dated"
            ? "Purged on or soon after this date, unless a legal hold covers it."
            : retention.kind === "kept_hired"
              ? "A hired candidate's record has no purge date while this stands."
              : "The retention clock starts when the role is marked Filled or Closed."}
        </p>
      )}
      {canManage ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {personHold ? (
            <ReleaseHoldButton holdId={personHold.id} label="Release candidate hold…" />
          ) : (
            <PlaceHoldButton scope="person" targetId={person.id} targetName={person.name} />
          )}
          <Link href="/records" className="text-sm font-semibold underline underline-offset-4">
            All records
          </Link>
        </div>
      ) : null}
    </div>
  );
}
