"use client";

import { useEffect, useState, useTransition } from "react";
import type { HirePrep } from "@/src/hiring/onboarding";
import { checklistIncompleteMessage } from "@/src/hiring/safeguard-checklist";
import { formatChurchDate } from "../../../../format";
import { hirePrepAction, moveAction } from "../../../actions";
import { StatusDialog, type Item } from "../../status-menu";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, textButton } from "../../../ui";
import { announceDecision } from "./messages-card";
import type { Candidate } from "./move-menu";

const CLOSE_OUT: Item = { kind: "closeOut", label: "Mark filled…", to: "filled" };
const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

/**
 * Story 8.1 (E08-REQ-01..06, AD-E8-8): marking someone Hired. The works-with-minors check comes first (where the
 * role has one), then the start date, the reason (as before, E02-REQ-48), a warning when the person was hired
 * before, and "Close this role". The hire is saved first. When "Close this role" is ticked the role's own Filled
 * close-out then opens, with its own checks; cancelling it leaves the candidate Hired and the role as it was.
 * The decision-message prompt follows once the dialogs are done.
 */
export function HiredDialog({
  open,
  candidate,
  initialReason = "",
  onClose,
  onFlow,
}: {
  open: boolean;
  candidate: Candidate;
  /** E03-REQ-47: a reason prefilled from the vote that offered the hire. */
  initialReason?: string;
  onClose: () => void;
  /** True while the hire is saving or the close-out is open, so the parent keeps this mounted after the hire. */
  onFlow?: (active: boolean) => void;
}) {
  const [prep, setPrep] = useState<HirePrep | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState("");
  const [reason, setReason] = useState(initialReason);
  const [closeRole, setCloseRole] = useState(true);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  // After the hire is saved: the close-out the client opens (E08-REQ-04), with the count its dialog needs.
  const [closeOut, setCloseOut] = useState<{ prep: HirePrep } | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    hirePrepAction(candidate.applicationId)
      .then((result) => {
        if (!alive) return;
        if (result.ok) setPrep(result.data);
        else setLoadError(result.error.message);
      })
      .catch(() => alive && setLoadError(CONNECTION));
    return () => {
      alive = false;
    };
  }, [open, candidate.applicationId]);

  const blocked = prep?.checklist && !prep.checklist.complete ? checklistIncompleteMessage(prep.checklist.open) : null;
  const offersClose = prep !== null && prep.roleStatus === "open";
  const ready = prep !== null && blocked === null && startDate !== "" && reason.trim() !== "";

  function finish() {
    onFlow?.(false);
    onClose();
    announceDecision(candidate.applicationId, "hired");
  }

  function submit() {
    if (!ready || !prep) return;
    setError(null);
    onFlow?.(true);
    startTransition(async () => {
      let result;
      try {
        result = await moveAction(candidate.applicationId, { kind: "hire", reason, startDate });
      } catch {
        onFlow?.(false);
        setError({ message: CONNECTION, fields: {} });
        return;
      }
      if (!result?.ok) {
        onFlow?.(false);
        setError({ message: result ? result.error.message : CONNECTION, fields: result?.ok === false ? (result.error.fields ?? {}) : {} });
        return;
      }
      announceSaved("Hire recorded");
      // This application is no longer open, so the close-out would decline one fewer.
      if (offersClose && closeRole) setCloseOut({ prep: { ...prep, openCount: Math.max(0, prep.openCount - 1) } });
      else finish();
    });
  }

  if (closeOut) {
    return (
      <StatusDialog
        item={CLOSE_OUT}
        roleId={closeOut.prep.roleId}
        title={closeOut.prep.roleTitle}
        openCount={closeOut.prep.openCount}
        onDone={finish}
        onClose={finish}
      />
    );
  }

  const fields = error?.fields ?? {};
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title={`Record hire: ${candidate.name}`} testId="hired-dialog">
      {loadError ? (
        <>
          <ErrorBox>{loadError}</ErrorBox>
          <div className="mt-4 flex justify-end">
            <button type="button" className={textButton} onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : !prep ? (
        <p className="text-base text-text-muted" role="status">
          Loading…
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          noValidate
        >
          <p className="text-sm text-text-muted">
            {candidate.name} · from {candidate.stageText}
          </p>
          {prep.checklist ? (
            <div className="mt-3" data-testid="hired-minors">
              <p className="eyebrow">Works with minors</p>
              <ul className="m-0 mt-1 list-none p-0 text-base">
                {prep.checklist.items.map((item) => (
                  <li key={item.item}>
                    {item.label}: <b>{item.stateLabel}</b>
                  </li>
                ))}
              </ul>
              {blocked ? (
                <p className="mt-2 text-sm font-semibold" data-testid="hired-blocked">
                  <span aria-hidden="true">⚠ </span>
                  {blocked}
                </p>
              ) : null}
            </div>
          ) : null}
          {prep.priorHire ? (
            <div
              className="mt-3 rounded-md border border-l-4 border-wheat border-l-[#a88f5c] bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] px-3 py-2.5 text-sm"
              data-testid="hired-prior"
            >
              <span aria-hidden="true">⚠ </span>
              <b>{candidate.firstName} was hired before.</b> Hired for {prep.priorHire.roleTitle} on {formatChurchDate(prep.priorHire.hiredOn)}. You can
              still record this hire.
            </div>
          ) : null}
          <label htmlFor="hired-start-date" className="mt-3 mb-1 block text-sm font-semibold">
            Start date <span className="font-normal text-text-muted">(required)</span>
          </label>
          <input
            id="hired-start-date"
            type="date"
            value={startDate}
            min={prep.range.min}
            max={prep.range.max}
            disabled={pending}
            aria-invalid={fields.startDate ? true : undefined}
            aria-describedby={fields.startDate ? "hired-start-date-error" : "hired-start-date-hint"}
            onChange={(e) => setStartDate(e.target.value)}
            className={`${inputClass} min-h-11 sm:w-56`}
          />
          <p id="hired-start-date-hint" className="mt-1 text-sm text-text-muted">
            {candidate.firstName}&apos;s first day. You can change it later from the ⋯ menu.
          </p>
          <FieldError id="hired-start-date-error" message={fields.startDate} />
          <label htmlFor="hired-reason" className="mt-3 mb-1 block text-sm font-semibold">
            Reason
          </label>
          <textarea
            id="hired-reason"
            rows={3}
            value={reason}
            disabled={pending}
            onChange={(e) => setReason(e.target.value)}
            placeholder={`Why is ${candidate.firstName} the hire? (for example, the consistory vote)`}
            aria-invalid={fields.reason ? true : undefined}
            aria-describedby={fields.reason ? "hired-reason-error" : "hired-reason-hint"}
            className={inputClass}
          />
          <p id="hired-reason-hint" className="mt-1 text-sm text-text-muted">
            Required. Saved in the history.
          </p>
          <FieldError id="hired-reason-error" message={fields.reason} />
          {offersClose ? (
            <div className="mt-3">
              <div className="flex items-start gap-2 text-base">
                <input
                  id="hired-close-role"
                  type="checkbox"
                  className="mt-1"
                  checked={closeRole}
                  disabled={pending}
                  aria-describedby="hired-close-role-hint"
                  onChange={(e) => setCloseRole(e.target.checked)}
                />
                <div>
                  <label htmlFor="hired-close-role">Close this role</label>
                  <p id="hired-close-role-hint" className="m-0 text-sm text-text-muted">
                    Next you&apos;ll finish marking it filled: the emailed-attachment count, a reason for the other open applications, and the
                    share links. Untick to keep hiring.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
          {error && Object.keys(fields).length === 0 ? (
            <div className="mt-3">
              <ErrorBox>{error.message}</ErrorBox>
            </div>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={textButton} disabled={pending} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={pending || !ready}>
              {pending ? "Record hire…" : "Record hire"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
