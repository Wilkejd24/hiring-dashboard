"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ShareLinkItem } from "@/src/access/share-links";
import { chipClass } from "@/app/ui/chip";
import { button } from "@/app/ui/styles";
import { formatDay, formatDayTime } from "../../format";
import { createShareLinkAction, revokeShareLinkAction, setShareLinkCandidatesAction } from "../share-link-actions";
import { emailedAttachmentsText, openedThroughLinkText } from "./share-link-text";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard, useChanged } from "../ui";

export type PickableCandidate = { id: string; name: string };
/** Any application of the role (for naming picks that are no longer open). */
export type RoleCandidate = PickableCandidate & { outcome: "hired" | "declined" | "withdrew" | null };

const OUTCOME_NOTE = { hired: "Hired", declined: "Declined, not shown", withdrew: "Withdrew, not shown" } as const;

type Problem = { message: string; fields?: Record<string, string> } | null;

function CandidatePicks({
  candidates,
  picked,
  onChange,
}: {
  candidates: (PickableCandidate & { note?: string; addable?: boolean })[];
  picked: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  if (candidates.length === 0) return <p className="text-sm text-text-muted">No open candidates to share.</p>;
  return (
    <fieldset className="max-h-64 overflow-y-auto rounded-(--radius) border border-border px-3 py-2">
      <legend className="eyebrow px-1">Candidates</legend>
      {candidates.map((c) => (
        <label key={c.id} className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={picked.has(c.id)}
            // Only open candidates can be added; a current pick can always be removed.
            disabled={c.addable === false && !picked.has(c.id)}
            onChange={(e) => {
              const next = new Set(picked);
              if (e.target.checked) next.add(c.id);
              else next.delete(c.id);
              onChange(next);
            }}
          />
          {c.name}
          {c.note ? <span className="text-sm text-text-muted">({c.note})</span> : null}
        </label>
      ))}
    </fieldset>
  );
}

/** E03-REQ-15, 16: label and picks; then the address once, with Copy. */
export function CreateDialog({
  roleId,
  candidates,
  initialPicked = [],
  onClose,
}: {
  roleId: string;
  candidates: PickableCandidate[];
  /** Story 7.15 (E07-REQ-89): the candidates ticked in the list. */
  initialPicked?: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set(initialPicked));
  const [problem, setProblem] = useState<Problem>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  useUnsavedGuard(useChanged({ label: label.trim(), picked: [...picked].sort() }) && address === null && !pending, "Discard this unsaved link?");

  function create() {
    setProblem(null);
    start(async () => {
      try {
        const result = await createShareLinkAction(roleId, { label, applicationIds: [...picked] });
        if (!result.ok) {
          setProblem({ message: result.error.message, fields: result.error.fields });
          return;
        }
        setAddress(result.data.address);
        // E07-REQ-91: copy the address as soon as it exists; the Copy button stays for browsers that refuse.
        try {
          await navigator.clipboard.writeText(result.data.address);
          setCopied(true);
        } catch {
          setCopied(false);
        }
      } catch {
        setProblem({ message: "Couldn't save. Check your connection and try again." });
      }
    });
  }

  async function copy() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function done() {
    setAddress(null);
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onClose={address ? done : onClose} title={address ? "Link created" : "New committee link"} testId="share-link-dialog">
      {address ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            Copy the address now and send it to the committee. <b>It is shown only this once.</b>
          </p>
          <label htmlFor="share-address" className="eyebrow">
            Link address
          </label>
          <input id="share-address" readOnly value={address} className={inputClass} onFocus={(e) => e.currentTarget.select()} data-testid="share-address" />
          <div className="flex items-center justify-end gap-2">
            {copied ? (
              <span role="status" className="text-sm font-semibold">
                Copied
              </span>
            ) : null}
            <button type="button" className={secondaryButton} onClick={() => void copy()}>
              Copy
            </button>
            <button type="button" className={primaryButton} onClick={done}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <p className="text-sm text-text-muted">
            The link shows only the candidates you pick: name, writeup and documents. Anyone with the link can open it until you revoke it or
            the role is Filled or Closed.
          </p>
          <div>
            <label htmlFor="share-label" className="eyebrow mb-1 block">
              Label
            </label>
            <input
              id="share-label"
              value={label}
              maxLength={60}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Personnel committee"
              className={inputClass}
              aria-invalid={problem?.fields?.label ? true : undefined}
            />
            <FieldError id="share-label-error" message={problem?.fields?.label} />
          </div>
          <CandidatePicks candidates={candidates} picked={picked} onChange={setPicked} />
          <FieldError id="share-picks-error" message={problem?.fields?.applicationIds} />
          {problem && !problem.fields ? <ErrorBox>{problem.message}</ErrorBox> : null}
          <div className="flex justify-end gap-2">
            <button type="button" className={textButton} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={pending}>
              {pending ? "Create link…" : "Create link"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

/**
 * E03-REQ-18: add and remove picks on an Active link. Every current pick is
 * listed and can be removed (Hired, Declined or Withdrew too); only open
 * candidates can be added.
 */
function EditDialog({
  link,
  candidates,
  roleCandidates,
  onClose,
}: {
  link: ShareLinkItem;
  candidates: PickableCandidate[];
  roleCandidates: RoleCandidate[];
  onClose: () => void;
}) {
  const router = useRouter();
  const start0 = new Set(link.applicationIds);
  const [picked, setPicked] = useState<Set<string>>(start0);
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, start] = useTransition();
  useUnsavedGuard(useChanged([...picked].sort()) && !pending, "Discard your changes to this link?");
  const open = new Set(candidates.map((c) => c.id));
  const items = [
    ...candidates.map((c) => ({ ...c, addable: true })),
    ...roleCandidates
      .filter((c) => start0.has(c.id) && !open.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, addable: false, note: c.outcome ? OUTCOME_NOTE[c.outcome] : undefined })),
  ];

  function save() {
    const add = [...picked].filter((id) => !start0.has(id));
    const remove = [...start0].filter((id) => !picked.has(id));
    setProblem(null);
    start(async () => {
      try {
        const result = await setShareLinkCandidatesAction(link.id, { add, remove });
        if (!result.ok) {
          setProblem({ message: result.error.message });
          return;
        }
        onClose();
        announceSaved("Link updated");
        router.refresh();
      } catch {
        setProblem({ message: "Couldn't save. Check your connection and try again." });
      }
    });
  }

  return (
    <Dialog open onClose={onClose} title={`Candidates on “${link.label}”`} testId="share-link-edit-dialog">
      <div className="flex flex-col gap-3">
        <CandidatePicks candidates={items} picked={picked} onChange={setPicked} />
        {problem ? <ErrorBox>{problem.message}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={primaryButton} disabled={pending} onClick={save}>
            {pending ? "Save…" : "Save"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** E03-REQ-21: revoke, after a confirmation. */
function RevokeDialog({ link, onClose }: { link: ShareLinkItem; onClose: () => void }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function revoke() {
    setProblem(null);
    start(async () => {
      try {
        const result = await revokeShareLinkAction(link.id);
        if (!result.ok) {
          setProblem(result.error.message);
          return;
        }
        onClose();
        announceSaved("Link revoked");
        router.refresh();
      } catch {
        setProblem("Couldn't save. Check your connection and try again.");
      }
    });
  }
  return (
    <Dialog open onClose={onClose} title={`Revoke “${link.label}”?`} testId="share-link-revoke-dialog">
      <p className="text-sm">The link stops working at once, for everyone who has it. It can&apos;t be turned back on; create a new link instead.</p>
      {problem ? (
        <div className="mt-3">
          <ErrorBox>{problem}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primaryButton} disabled={pending} onClick={revoke}>
          {pending ? "Revoke link…" : "Revoke link"}
        </button>
      </div>
    </Dialog>
  );
}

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
