"use client";

import { useEffect, useState, useTransition } from "react";
import type { HirePrep } from "@/data/hiring/hire-start-date";
import { formatChurchDate } from "@/components/formatting/format";
import { hirePrepAction, moveAction } from "@/app/(staff)/roles/move-actions";
import { StatusDialog, type Item } from "./status-dialog";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { announceDecision } from "./move-announcements";
import type { Candidate } from "./move-wording";

const CLOSE_OUT: Item = { kind: "closeOut", label: "Mark filled…", to: "filled" };
const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

/**
 * Story 8.1 (E08-REQ-01..06, AD-E8-8): marking someone Hired: the start date, the reason (as before, E02-REQ-48), a warning when the person was hired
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
  const [prep, setPrep] = useState<(HirePrep & { opensOnboarding: boolean }) | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState("");
  const [reason, setReason] = useState(initialReason);
  const [closeRole, setCloseRole] = useState(true);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  // After the hire is saved: the close-out the client opens (E08-REQ-04), with the count its dialog needs.
  const [closeOut, setCloseOut] = useState<{ prep: HirePrep } | null>(null);

  useUnsavedGuard(useChanged({ startDate, reason: reason.trim(), closeRole }) && open && closeOut === null && !pending, "Discard this unsaved hire?");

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

  const offersClose = prep !== null && prep.roleStatus === "open";
  const ready = prep !== null && startDate !== "" && reason.trim() !== "";

  // Story 20.2: the hire's onboarding is one press away, without taking the person off what they were doing.
  const saved = () => announceSaved("Hire recorded", !prep?.opensOnboarding ? undefined : { href: `/onboarding/${candidate.applicationId}`, label: "Open onboarding" });

  function finish() {
    if (closeOut) saved();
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
      saved();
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
          {prep.priorHire ? (
            <div
              className="mt-3 rounded-md border border-l-4 border-wheat border-l-(--wheat-deep) bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,var(--tint))] px-3 py-2.5 text-sm"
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
