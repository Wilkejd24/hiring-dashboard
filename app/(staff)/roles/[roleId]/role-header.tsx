import Link from "next/link";
import type { DecisionReadout, RoleDetail } from "@/src/access/roles";
import { roleStatusLabel } from "@/src/hiring/model";
import { formatDay } from "../../format";
import { FlagBadges, RoleStatusBadge } from "../badges";
import { RoleStatusMenu } from "./status-menu";

/**
 * E02-UX-06, 18: title, status badge, flag badges; the status menu for the
 * hiring manager; the close-out summary (who, when, count, declines); the tabs.
 */
export function RoleHeader({
  role,
  tab,
  manages,
  decisionReadout = null,
  sends = false,
}: {
  role: RoleDetail;
  tab: "candidates" | "setup";
  manages: boolean;
  /** OKR-2, E05-REQ-33: shown on Filled and Closed roles. */
  decisionReadout?: DecisionReadout | null;
  /** `message.send`: the Send decision messages link. */
  sends?: boolean;
}) {
  const ended = role.status === "filled" || role.status === "closed";
  return (
    <div className="flex flex-col gap-3">
      <p className="eyebrow">
        <Link href="/roles" className="underline underline-offset-4">
          Roles
        </Link>{" "}
        ›
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl">{role.title}</h1>
          <RoleStatusBadge status={role.status} />
          <FlagBadges ministerial={role.ministerial} worksWithMinors={role.worksWithMinors} />
        </div>
        {manages ? <RoleStatusMenu roleId={role.id} title={role.title} status={role.status} openCount={role.openCount} /> : null}
      </div>
      {ended ? (
        <p className="rounded-lg border border-alabaster bg-white px-4 py-3 text-base" data-testid="close-out-summary">
          {roleStatusLabel(role.status)}
          {role.closedAt ? ` ${formatDay(role.closedAt)}` : ""}
          {role.closedByName ? ` by ${role.closedByName}` : ""} · <b>Emailed attachments during this hire: {role.attachmentCount ?? 0}</b>
          {role.closeOutDeclinedCount && role.closeOutReason ? (
            <>
              {" "}
              · {role.closeOutDeclinedCount} open {role.closeOutDeclinedCount === 1 ? "application" : "applications"} declined: “
              {role.closeOutReason}”
            </>
          ) : null}
        </p>
      ) : null}
      {ended && decisionReadout ? <DecisionReadoutLine roleId={role.id} readout={decisionReadout} sends={sends} /> : null}
      <nav aria-label="Role" className="mt-2 flex gap-1 border-b border-alabaster">
        <TabLink href={`/roles/${role.id}`} current={tab === "candidates"}>
          Candidates
        </TabLink>
        <TabLink href={`/roles/${role.id}/setup`} current={tab === "setup"}>
          Setup
        </TabLink>
      </nav>
    </div>
  );
}

/**
 * OKR-2, E05-REQ-33, E05-UJ-4: "Decision messages: 4 of 6 told · 3 within 5
 * business days", and Send decision messages while someone is waiting for
 * one (not told and no send under way).
 */
function DecisionReadoutLine({ roleId, readout, sends }: { roleId: string; readout: DecisionReadout; sends: boolean }) {
  return (
    <p
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-alabaster bg-white px-4 py-3 text-base"
      data-testid="decision-readout"
    >
      <span data-testid="decision-readout-text">
        <b>Decision messages:</b> <span className="tabular-nums">{readout.told} of {readout.decided}</span> told ·{" "}
        <span className="tabular-nums">{readout.toldWithin}</span> within 5 business days
      </span>
      {sends && readout.waiting > 0 ? (
        <Link
          href={`/roles/${roleId}/decisions`}
          className="rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster"
          data-testid="send-decisions-link"
        >
          Send decision messages
        </Link>
      ) : null}
    </p>
  );
}

function TabLink({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`-mb-px border-b-[3px] px-3.5 py-2 text-sm font-semibold ${current ? "border-terracotta" : "border-transparent"}`}
    >
      {children}
    </Link>
  );
}

/** E02-UX-101: a role or application that is not found. */
export function NotAvailable({ message }: { message: string }) {
  return (
    <section className="flex flex-col gap-4" data-testid="not-available">
      <h1 className="text-3xl">Not available</h1>
      <p className="text-base">{message}</p>
      <p>
        <Link href="/roles" className="font-semibold underline underline-offset-4">
          Back to Roles
        </Link>
      </p>
    </section>
  );
}
