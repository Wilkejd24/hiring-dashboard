"use client";

import { useState } from "react";
import type { ShareLinkItem } from "@/data/access/share-links";
import { chipClass } from "@/components/display/chip";
import { button } from "@/components/controls/styles";
import { formatDay, formatDayTime } from "@/components/formatting/format";
import { emailedAttachmentsText, openedThroughLinkText } from "./share-link-text";
import { secondaryButton } from "../ui";
import { CreateDialog } from "./create-share-link-dialog";
import { EditDialog } from "./edit-share-link-dialog";
import { RevokeDialog } from "./revoke-share-link-dialog";
import type { PickableCandidate, RoleCandidate } from "./share-link-picks";

type Open = { kind: "create" } | { kind: "edit"; link: ShareLinkItem } | { kind: "revoke"; link: ShareLinkItem } | null;

/**
 * The role page's Committee links card (E03-REQ-15..24, 35). Everyone who sees
 * the role reads the list; `canManage` (`share_link.manage`) shows Share
 * candidates, Edit candidates and Revoke. `shareable`: the role is Open or On hold.
 */
export function ShareLinksCard({
  roleId,
  links,
  openedCount,
  attachmentCount,
  candidates,
  roleCandidates,
  canManage,
  shareable,
  openNew = false,
}: {
  roleId: string;
  links: ShareLinkItem[];
  openedCount: number;
  /** The role's emailed-attachment count, entered at close-out; null while the role is open. */
  attachmentCount: number | null;
  candidates: PickableCandidate[];
  roleCandidates: RoleCandidate[];
  canManage: boolean;
  shareable: boolean;
  /** ?new=1 from the role menu: open the create dialog on arrival. */
  openNew?: boolean;
}) {
  const [open, setOpen] = useState<Open>(openNew && canManage && shareable ? { kind: "create" } : null);
  return (
    <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="share-links-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0">Committee links</h4>
        {canManage && shareable ? (
          <button type="button" className={secondaryButton} onClick={() => setOpen({ kind: "create" })}>
            New committee link
          </button>
        ) : null}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-1 text-sm text-text-muted tabular-nums">
        <span data-testid="link-opened-count">{openedThroughLinkText(openedCount)}</span>
        <span aria-hidden="true">·</span>
        <span data-testid="emailed-attachment-count">{emailedAttachmentsText(attachmentCount)}</span>
      </p>
      {links.length === 0 ? (
        <p className="mt-2 text-sm text-text-muted">No committee links yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {links.map((l) => (
            <li key={l.id} className="rounded-(--radius-lg) border border-border bg-surface-subtle p-4" data-testid="share-link-row">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <b data-testid="share-link-label">{l.label}</b>
                  <span
                    className={chipClass(l.status === "active" ? "success" : "danger")}
                    data-testid="share-link-status"
                  >
                    {l.status === "active" ? "Active" : l.revokeReason === "role_ended" ? "Revoked (role ended)" : "Revoked"}
                  </span>
                  <span className="text-sm tabular-nums" data-testid="share-link-count">
                    {l.candidateCount} {l.candidateCount === 1 ? "candidate" : "candidates"}
                  </span>
                </span>
                {canManage && l.status === "active" ? (
                  <span className="flex gap-2">
                    <button type="button" className={button({ variant: "ghost", size: "sm" })} onClick={() => setOpen({ kind: "edit", link: l })}>
                      Edit candidates
                    </button>
                    <button type="button" className={button({ variant: "ghost", size: "sm" })} onClick={() => setOpen({ kind: "revoke", link: l })}>
                      Revoke
                    </button>
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[13px] font-semibold text-text-muted">
                Created by {l.createdByName} · {formatDay(l.createdAt)}
                {l.revokedAt ? ` · revoked ${formatDay(l.revokedAt)}` : ""}
              </p>
              {l.viewerSummary.length > 0 ? (
                <ul className="mt-2 border-t border-divider pt-2 text-sm" data-testid="share-link-viewers">
                  {l.viewerSummary.map((v) => (
                    <li key={v.name.toLowerCase()} data-testid="share-link-viewer">
                      <span className="font-semibold">{v.name}</span>{" "}
                      <span className="text-text-muted tabular-nums">
                        {v.opens} {v.opens === 1 ? "open" : "opens"} · first {formatDayTime(v.firstSeenAt)} · last {formatDayTime(v.lastSeenAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-text-muted">Not opened yet.</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {open?.kind === "create" ? <CreateDialog roleId={roleId} candidates={candidates} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "edit" ? <EditDialog link={open.link} candidates={candidates} roleCandidates={roleCandidates} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "revoke" ? <RevokeDialog link={open.link} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
