/** The Records card on the Review step: the role's legal hold, and the buttons to place or release it (story 6.6). */
import Link from "@/components/controls/link";
import type { getRoleHold } from "@/data/access/records";
import { formatDay } from "@/components/formatting/format";
import { PlaceHoldButton, ReleaseHoldButton } from "@/components/records/hold-controls";

export function RoleHoldCard({ hold, role }: { hold: Awaited<ReturnType<typeof getRoleHold>>["hold"]; role: { id: string; title: string } }) {
  return (
    <div className="rounded-(--radius-lg) border border-border bg-surface-subtle p-4" data-testid="role-records">
      <h4 className="mb-1">Records</h4>
      {hold ? (
        <>
          <p className="text-base" data-testid="role-hold-status">
            <b>On legal hold</b>
            <span className="text-sm text-text-muted">
              {" "}
              · placed {formatDay(hold.placedAt)} by {hold.placedByName}
            </span>
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm" data-testid="role-hold-reason">
            {hold.reason}
          </p>
          <p className="mt-1 text-sm text-text-muted">No application in this role is purged while the hold is on.</p>
          <div className="mt-3">
            <ReleaseHoldButton holdId={hold.id} label="Release role hold…" />
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-text-muted">
            A legal hold on the role keeps every application in it from being purged, until it is released.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PlaceHoldButton scope="role" targetId={role.id} targetName={role.title} />
            <Link href="/settings/records" className="text-sm font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
              All records
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
