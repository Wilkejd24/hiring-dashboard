import Link from "next/link";
import type { ApplicationProfile } from "@/src/access/candidates";
import { formatDay, formatUtcDay } from "../../../../format";
import { ExportCandidateLink } from "../../../../records/export-link";
import { PlaceHoldButton, ReleaseHoldButton } from "../../../../records/hold-controls";

/**
 * Story 6.6 (E06-REQ-06..09): this application's purge date, or that a legal
 * hold covers it. Users with `record.manage` see hold reasons and place or
 * release the candidate's hold; a role hold is released on the role's Setup tab.
 * Story 6.8: they also download the candidate's whole record as a ZIP.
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
    <div className="order-4 rounded-lg border border-alabaster bg-white p-5" data-testid="records-card">
      <h4>Records</h4>
      <p className="mt-2 text-base" data-testid="records-status">
        {holds.length > 0 ? (
          <b>On legal hold</b>
        ) : retention.kind === "dated" ? (
          <>
            Kept until <b className="tabular-nums">{formatUtcDay(retention.purgeOn)}</b>
          </>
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
              <span className="text-[#6d6a66]">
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
        <p className="mt-1 text-sm text-[#6d6a66]">
          {retention.kind === "dated"
            ? "Purged on or soon after this date, unless a legal hold covers it."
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
          <ExportCandidateLink personId={person.id} />
          <Link href="/records" className="text-sm font-semibold underline underline-offset-4">
            All records
          </Link>
        </div>
      ) : null}
    </div>
  );
}
