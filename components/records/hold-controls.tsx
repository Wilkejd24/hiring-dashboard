"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { placeLegalHoldAction, releaseLegalHoldAction } from "@/app/(staff)/records/actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** E06-REQ-10: the longest hold reason (mirrors `LEGAL_HOLD_REASON_MAX`; the server checks it). */
const REASON_MAX = 1000;

/**
 * E06-REQ-07, 10: "Place legal hold…" and its dialog. The reason is required;
 * Place hold stays disabled until it has a non-space character.
 */
export function PlaceHoldButton({ scope, targetId, targetName }: { scope: "person" | "role"; targetId: string; targetName: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  useUnsavedGuard(open && reason.trim() !== "" && !pending, "Discard your unsaved reason?");
  const noun = scope === "person" ? "candidate" : "role";

  function close() {
    setOpen(false);
    setReason("");
    setError(null);
    button.current?.focus();
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await placeLegalHoldAction({ scope, targetId, reason });
        if (result.ok) {
          announceSaved("Legal hold placed.");
          close();
          router.refresh();
        } else {
          setError({ message: result.error.message, field: result.error.fields?.reason });
        }
      } catch {
        setError({ message: COULD_NOT_SAVE });
      }
    });
  }

  return (
    <>
      <button ref={button} type="button" className={secondaryButton} onClick={() => setOpen(true)} data-testid={`place-hold-${scope}`}>
        Place legal hold…
      </button>
      <Dialog open={open} onClose={close} title={`Place a legal hold on this ${noun}`} testId="place-hold-dialog">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          noValidate
        >
          <p className="text-sm text-text-muted">
            {targetName} ·{" "}
            {scope === "person" ? "covers every application of this candidate" : "covers every application in this role"}. Nothing
            covered is purged until the hold is released.
          </p>
          <label htmlFor="hold-reason" className="mt-3 mb-1 block text-sm font-semibold">
            Reason
          </label>
          <textarea
            id="hold-reason"
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={error?.field ? true : undefined}
            aria-describedby={error?.field ? "hold-reason-error" : "hold-reason-hint"}
            className={inputClass}
          />
          <p id="hold-reason-hint" className="mt-1 text-sm text-text-muted">
            Required. Seen only by hiring managers and admins; never written to the access log.
          </p>
          <FieldError id="hold-reason-error" message={error?.field} />
          {error && !error.field ? (
            <div className="mt-3">
              <ErrorBox>{error.message}</ErrorBox>
            </div>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={textButton} onClick={close}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={pending || reason.trim() === ""}>
              {pending ? "Placing hold…" : "Place hold"}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** E06-REQ-09: "Release hold…" with a confirmation. The hold's record stays. */
export function ReleaseHoldButton({ holdId, label = "Release hold…" }: { holdId: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  function close() {
    setOpen(false);
    setError(null);
    button.current?.focus();
  }

  function release() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await releaseLegalHoldAction(holdId);
        if (result.ok) {
          announceSaved("Legal hold released.");
          close();
          router.refresh();
        } else {
          setError(result.error.message);
        }
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <>
      <button ref={button} type="button" className={secondaryButton} onClick={() => setOpen(true)} data-testid="release-hold">
        {label}
      </button>
      <Dialog open={open} onClose={close} title="Release this legal hold?" testId="release-hold-dialog">
        <p className="text-base">
          The covered applications go back to their normal purge dates. The hold stays on the record with who released it and when.
        </p>
        {error ? (
          <div className="mt-3">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={close}>
            Cancel
          </button>
          <button type="button" className={primaryButton} disabled={pending} onClick={release}>
            {pending ? "Releasing…" : "Release hold"}
          </button>
        </div>
      </Dialog>
    </>
  );
}
