"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { setArchivedAction } from "../../../actions";
import { announceSaved, Dialog, ErrorBox, primaryButton, secondaryButton, textButton } from "../../../ui";

const FAILED = "Couldn't save. Check your connection and try again.";

/**
 * Story 6.11 (E06-REQ-28): "Archive…" with a confirmation. Archiving hides the
 * person and every application they have from lists, search, counts and share
 * links; nothing is deleted and the purge date is unchanged.
 */
export function ArchiveButton({ applicationId, name, applicationCount }: { applicationId: string; name: string; applicationCount: number }) {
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

  function archive() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setArchivedAction(applicationId, true);
        if (result.ok) {
          announceSaved(`${name} archived.`);
          close();
          router.refresh();
        } else {
          setError(result.error.message);
        }
      } catch {
        setError(FAILED);
      }
    });
  }

  return (
    <>
      <button ref={button} type="button" className={secondaryButton} onClick={() => setOpen(true)} data-testid="archive-candidate">
        Archive…
      </button>
      <Dialog open={open} onClose={close} title={`Archive ${name}?`} testId="archive-dialog">
        <p className="text-base">
          For someone added by mistake.{" "}
          {applicationCount > 1 ? `All ${applicationCount} of their applications are` : "Their application is"} hidden from candidate lists,
          search, the roles home and share links. Nothing is deleted, and the purge date stays the same. You can unarchive from this page or
          the role&apos;s Archived filter.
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
          <button type="button" className={primaryButton} disabled={pending} onClick={archive}>
            {pending ? "Archiving…" : "Archive"}
          </button>
        </div>
      </Dialog>
    </>
  );
}

/** Story 6.11 (E06-REQ-31): Unarchive on the archived banner; no confirmation (nothing is lost). */
export function UnarchiveButton({ applicationId, name }: { applicationId: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function unarchive() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setArchivedAction(applicationId, false);
        if (result.ok) {
          announceSaved(`${name} unarchived.`);
          router.refresh();
        } else {
          setError(result.error.message);
        }
      } catch {
        setError(FAILED);
      }
    });
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" className={secondaryButton} disabled={pending} onClick={unarchive} data-testid="unarchive-candidate">
        {pending ? "Unarchiving…" : "Unarchive"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </span>
  );
}
