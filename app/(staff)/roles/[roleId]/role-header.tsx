import Link from "@/components/controls/link";
import type { DecisionReadout, RoleDetail } from "@/data/access/roles";
import { publicHref } from "@/data/core/addresses";
import { churchDate } from "@/data/core/church-date";
import { applyByPassed, isListed, roleStatusLabel } from "@/data/hiring/model";
import { ChevronRight } from "@/components/icons/icons";
import { chipClass } from "@/components/display/chip";
import { button } from "@/components/controls/styles";
import { formatDay } from "@/components/formatting/format";
import { FlagBadges, RoleStatusBadge } from "@/components/candidate/badges";
import { PostingActions } from "./posting-actions";
import { RoleStatusMenu, type RoleMenuLink } from "./status-menu";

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
  canImport = false,
  canShare = false,
  waiting = 0,
  needYou,
  reviewHref,
}: {
  role: RoleDetail;
  tab: "candidates" | "committee" | "setup" | "boards";
  manages: boolean;
  /** OKR-2, E05-REQ-33: shown on Filled and Closed roles. */
  decisionReadout?: DecisionReadout | null;
  /** `message.send`: the Send decision messages link. */
  sends?: boolean;
  /** `candidate.import` and the role takes imports (not Draft, not Filled or Closed). */
  canImport?: boolean;
  /** `share_link.manage` on an Open or On hold role. */
  canShare?: boolean;
  /** Applications that still need a decision message. */
  waiting?: number;
  /** Story 10.4: people who need the user, for the facts line (Candidates tab only). */
  needYou?: number;
  /** Review opened on the first new applicant, where the page knows who that is. */
  reviewHref?: string;
}) {
  const ended = role.status === "filled" || role.status === "closed";
  const today = churchDate(new Date());
  // E07-REQ-83: each item only when it applies.
  const links: RoleMenuLink[] = [
    ...(manages && (role.status === "open" || role.status === "on_hold") ? [{ href: reviewHref ?? `/roles/${role.id}/review`, label: "Review new applicants" }] : []),
    ...(manages && role.status === "open" ? [{ href: `/roles/${role.id}/boards`, label: "Post to job boards", wideOnly: isListed(role, today) }] : []),
    ...(manages ? [{ href: `/roles/${role.id}/setup`, label: "Setup" }] : []),
    ...(canImport ? [{ href: `/roles/${role.id}/import`, label: "Import candidates" }] : []),
    ...(canShare ? [{ href: `/roles/${role.id}/committee?new=1`, label: "Share with committee" }] : []),
    ...(sends && waiting > 0 && role.status !== "draft" ? [{ href: `/roles/${role.id}/decisions`, label: "Send decision messages" }] : []),
  ];
  // Story 17.4: Setup has the full stage editor; filled roles are as before.
  const stageList =
    manages && role.status !== "filled" && tab !== "setup"
      ? {
          roleId: role.id,
          stages: role.currentVersion.definition.stages.map((s) => ({ id: s.id, name: s.name })),
          open: role.openByStage,
          archived: role.archivedByStage,
        }
      : undefined;
  return (
    <div className="flex flex-col gap-3 max-[759px]:gap-2">
      <p className="flex items-center gap-1 text-[13px] font-semibold text-text-muted max-[759px]:-my-2">
        <Link href="/roles" className="max-[759px]:inline-flex max-[759px]:min-h-11 max-[759px]:items-center text-text-muted no-underline hover:text-text hover:underline">
          Roles
        </Link>
        <ChevronRight size={14} className="text-text-faint" />
      </p>
      {/* Below 760px: the title with the ⋯ menu beside it; posting actions live in that menu. */}
      <div className="flex flex-wrap items-start justify-between gap-3 max-[759px]:grid max-[759px]:grid-cols-[minmax(0,1fr)_auto] max-[759px]:gap-y-1">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1>{role.title}</h1>
            <RoleStatusBadge status={role.status} />
            <FlagBadges worksWithMinors={role.worksWithMinors} />
          </div>
          <p className="text-sm text-text-muted tabular-nums" data-testid="role-facts">
            {[
              role.openedAt ? `Opened ${formatDay(role.openedAt)}` : null,
              ended ? null : `${role.openCount} active`,
              needYou !== undefined && !ended ? `${needYou} need you` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-[759px]:contents">
          {applyByPassed(role, today) ? (
            <span className="inline-flex flex-wrap items-center gap-2 max-[759px]:order-last max-[759px]:col-span-2" data-testid="apply-by-passed">
              <span className={chipClass("warning")}>Apply-by date passed · not listed</span>
              {manages ? (
                <Link href={`/roles/${role.id}/setup?step=2`} className="inline-flex min-h-11 items-center font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
                  Change date
                </Link>
              ) : null}
            </span>
          ) : null}
          {isListed(role, today) ? (
            <div className="contents max-[759px]:hidden">
              <PostingActions roleId={role.id} title={role.title} publicOrigin={publicHref("")} canPostToBoards={manages} />
            </div>
          ) : null}
          <RoleStatusMenu
            roleId={role.id}
            title={role.title}
            status={role.status}
            openCount={role.openCount}
            canChangeStatus={manages}
            links={links}
            stages={stageList}
            phoneItems={isListed(role, today) ? <PostingActions roleId={role.id} title={role.title} publicOrigin={publicHref("")} canPostToBoards={manages} asMenuItems /> : null}
          />
        </div>
      </div>
      {ended ? (
        <p className="rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-sm shadow-card" data-testid="close-out-summary">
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
      <nav aria-label="Role" className="mt-2 max-[759px]:mt-0 flex gap-1 overflow-x-auto border-b border-border">
        <TabLink href={`/roles/${role.id}`} current={tab === "candidates"}>
          Candidates
        </TabLink>
        {role.status === "draft" ? null : (
          <TabLink href={`/roles/${role.id}/committee`} current={tab === "committee"}>
            Committee link
          </TabLink>
        )}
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
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-sm shadow-card"
      data-testid="decision-readout"
    >
      <span data-testid="decision-readout-text">
        <b>Decision messages:</b> <span className="tabular-nums">{readout.told} of {readout.decided}</span> told ·{" "}
        <span className="tabular-nums">{readout.toldWithin}</span> within 5 business days
        {readout.byChoice ? <> · <span className="tabular-nums">{readout.byChoice}</span> by choice not told</> : null}
      </span>
      {sends && readout.waiting > 0 ? (
        <Link
          href={`/roles/${roleId}/decisions`}
          className={button({ variant: "secondary", size: "sm" })}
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
      className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 max-[759px]:min-h-11 text-sm font-semibold no-underline hover:no-underline ${current ? "border-accent text-text hover:bg-surface-subtle" : "border-transparent text-text-muted hover:text-text"}`}
    >
      {children}
    </Link>
  );
}

/** E02-UX-101: a role or application that is not found. */
export function NotAvailable({ message }: { message: string }) {
  return (
    <section className="flex flex-col gap-4" data-testid="not-available">
      <h1>Not available</h1>
      <p className="text-base">{message}</p>
      <p>
        <Link href="/roles" className="font-semibold text-accent underline underline-offset-4">
          Back to Roles
        </Link>
      </p>
    </section>
  );
}
