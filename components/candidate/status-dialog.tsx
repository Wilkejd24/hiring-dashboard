"use client";

// The dialog that confirms a change of role status: open, mark filled, close or reopen.

import { useActionState } from "react";
import type { RoleStatus } from "@/data/hiring/model";
import { changeRoleStatusAction } from "@/app/(staff)/roles/role-actions";
import type { FormState } from "../../data/access/hiring-action-guard";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { submitKeepingText } from "@/components/forms/submit-keeping-text";
import { useUnsavedGuard, useFormChanged } from "@/components/unsaved-work/leaving";

export type Item =
  | { kind: "now"; label: string; to: RoleStatus }
  | { kind: "open" | "closeOut" | "reopenClosed"; label: string; to: RoleStatus };

/** The role status dialogs, also opened by the Hired dialog's "Close this role" (E08-REQ-04, AD-E8-8). */
export function StatusDialog({
  item,
  roleId,
  title,
  openCount,
  onDone,
  onClose,
}: {
  item: Item | null;
  roleId: string;
  title: string;
  openCount: number;
  onDone: () => void;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    const result = await changeRoleStatusAction(previous, formData);
    if (result?.ok) onDone();
    return result;
  }, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const { ref: form, changed, onChange } = useFormChanged();
  useUnsavedGuard(item !== null && changed && !pending, "Discard your unsaved changes?");
  // A reason asked for while this page showed no open applications (one was added meanwhile): say so and reload.
  const staleCount = openCount === 0 && Boolean(fields.declineReason);
  const formError =
    state && !state.ok && (!state.error.fields || staleCount)
      ? staleCount
        ? "Applications were added since this page loaded. Reload the page and try again."
        : state.error.message
      : null;
  const heading =
    item?.kind === "open"
      ? `Open ${title}?`
      : item?.kind === "reopenClosed"
        ? `Reopen ${title}?`
        : item?.to === "filled"
          ? `Mark ${title} filled`
          : `Close ${title}`;
  const verb = item?.kind === "open" ? "Open role" : item?.kind === "reopenClosed" ? "Reopen" : item?.to === "filled" ? "Mark filled" : "Close role";

  return (
    <Dialog open={item !== null} onClose={onClose} title={heading} testId="status-dialog">
      <form ref={form} onChange={onChange} onSubmit={submitKeepingText(formAction)} noValidate>
        <input type="hidden" name="roleId" value={roleId} />
        <input type="hidden" name="to" value={item?.to ?? ""} />
        {item?.kind === "open" ? (
          <p className="text-base">You can still change stages after it opens.</p>
        ) : null}
        {item?.kind === "reopenClosed" ? (
          <p className="text-base">
            Applications declined at close-out stay Declined. Reopen them one at a time from their profiles.
          </p>
        ) : null}
        {item?.kind === "closeOut" ? (
          <>
            {/* E02-UX-16, 17: how many open applications will be declined, then the one reason. Hired ones are not touched. */}
            <p className="text-base" data-testid="close-out-count">
              {openCount === 0
                ? "No open applications to decline."
                : `${openCount} open ${openCount === 1 ? "application" : "applications"} will be declined with the reason below.`}{" "}
              Hired applications are not affected.
            </p>
            {openCount > 0 ? (
              <>
                <label htmlFor="decline-reason" className="mt-3 mb-1 block text-sm font-semibold">
                  Reason for declining the open applications <span className="font-normal text-text-muted">(required)</span>
                </label>
                <textarea
                  id="decline-reason"
                  name="declineReason"
                  rows={2}
                  maxLength={500}
                  placeholder="Position filled. Thank you for your interest."
                  aria-invalid={fields.declineReason ? true : undefined}
                  aria-describedby={fields.declineReason ? "decline-reason-error" : undefined}
                  className={inputClass}
                />
                <FieldError id="decline-reason-error" message={fields.declineReason} />
              </>
            ) : null}
            <label htmlFor="attachment-count" className="mt-3 mb-1 block text-sm font-semibold">
              How many documents were emailed as attachments during this hire?{" "}
              <span className="font-normal text-text-muted">(required)</span>
            </label>
            <input
              id="attachment-count"
              name="attachmentCount"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              aria-invalid={fields.attachmentCount ? true : undefined}
              aria-describedby={fields.attachmentCount ? "attachment-count-error" : "attachment-count-hint"}
              className={`${inputClass} w-32`}
            />
            <p id="attachment-count-hint" className="mt-1 text-sm text-text-muted">
              Count resumes, letters and other files sent by email instead of through the dashboard. Enter 0 if none.
            </p>
            <FieldError id="attachment-count-error" message={fields.attachmentCount} />
            <p className="mt-3 text-sm text-text-muted">A filled role can&apos;t reopen. A closed role can.</p>
          </>
        ) : null}
        {formError ? (
          <div className="mt-3">
            <ErrorBox>{formError}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending}>
            {pending ? `${verb}…` : verb}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
