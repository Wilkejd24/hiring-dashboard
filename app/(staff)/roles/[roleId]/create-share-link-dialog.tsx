"use client";

// The dialog that makes a new committee link and shows its address once.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { createShareLinkAction } from "../share-link-actions";
import { CandidatePicks, type PickableCandidate, type Problem } from "./share-link-picks";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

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
        setProblem({ message: COULD_NOT_SAVE });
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
            The link shows only the candidates you pick: name, writeup, video links from the application and documents. Anyone with the link can open it until you revoke it or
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
