"use client";

// The dialog that adds and removes the candidates on an active committee link.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ShareLinkItem } from "@/data/access/share-links";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { setShareLinkCandidatesAction } from "../share-link-actions";
import { CandidatePicks, OUTCOME_NOTE, type PickableCandidate, type Problem, type RoleCandidate } from "./share-link-picks";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/**
 * E03-REQ-18: add and remove picks on an Active link. Every current pick is
 * listed and can be removed (Hired, Declined or Withdrew too); only open
 * candidates can be added.
 */
export function EditDialog({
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
        setProblem({ message: COULD_NOT_SAVE });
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
