"use client";

import { button, inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteCandidateAction, setArchivedAction } from "../candidate-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** E07-REQ-15: the destructive confirm is Clay with white bold text (never Terracotta, which marks the one primary action). */
const DESTRUCTIVE_BUTTON = button({ variant: "danger" });
/** While a change is saving, Escape and Cancel do nothing (the dialog stays until it finishes). */
const ignore = () => {};

/**
 * Story 6.11 (E06-REQ-28): "Archive…" with a confirmation. Archiving hides the
 * person and every application they have from lists, search, counts and share
 * links; nothing is deleted and the purge date is unchanged.
 */
export function ArchiveDialog({
  open,
  onClose,
  applicationId,
  name,
  applicationCount,
  onArchived,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  name: string;
  applicationCount: number;
  /** Story 17.3: the list announces the archive itself, with Undo. */
  onArchived?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function close() {
    setError(null);
    onClose();
  }

  function archive() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setArchivedAction(applicationId, true);
        if (result.ok) {
          if (onArchived) onArchived();
          else announceSaved(`${name} archived.`);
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
      <Dialog open={open} onClose={pending ? ignore : close} title={`Archive ${name}?`} testId="archive-dialog">
        <p className="text-base">
          For someone added by mistake.{onArchived ? ` This hides ${name} from every role they applied for.` : ""}{" "}
          {applicationCount > 1 ? `All ${applicationCount} of their applications are` : "Their application is"} hidden from candidate lists,
          search, the roles home and committee links. Nothing is deleted, and the purge date stays the same. You can unarchive from this page or
          the role&apos;s Archived filter.
        </p>
        {error ? (
          <div className="mt-3">
            <ErrorBox>{error}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={close} disabled={pending}>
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
        setError(COULD_NOT_SAVE);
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

const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Story 6.11 part 2 (E06-REQ-34, 35): "Delete permanently…" (admin only). The
 * admin types the candidate's name; Delete stays disabled until it matches
 * (the server checks it again). On success the role page opens with a notice.
 */
export function DeleteDialog({
  open,
  onClose,
  applicationId,
  roleId,
  name,
  applicationCount,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  roleId: string;
  name: string;
  applicationCount: number;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function close() {
    setTyped("");
    setError(null);
    onClose();
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteCandidateAction(applicationId, typed);
        if (result.ok) {
          router.push(`/roles/${roleId}?deleted=1`);
        } else {
          setError({ message: result.error.message, field: result.error.fields?.confirmName });
        }
      } catch {
        setError({ message: COULD_NOT_SAVE });
      }
    });
  }

  return (
    <>
      <Dialog open={open} onClose={pending ? ignore : close} title={`Delete ${name} permanently?`} testId="delete-dialog">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            remove();
          }}
          noValidate
        >
          <p className="text-base">
            For spam or the wrong person. This deletes {name},{" "}
            {applicationCount > 1 ? `all ${applicationCount} of their applications` : "their application"}, notes, ratings, steps, messages,
            documents and stored files right away. It can&apos;t be undone. The access log keeps one entry with counts only.
          </p>
          <p className="mt-2 text-base">Nobody is notified, and any upcoming interview is removed from Google Calendar.</p>
          <label htmlFor="delete-confirm-name" className="mt-3 mb-1 block text-sm font-semibold">
            Type <b>{name}</b> to confirm
          </label>
          <input
            id="delete-confirm-name"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-invalid={error?.field ? true : undefined}
            aria-describedby={error?.field ? "delete-confirm-name-error" : undefined}
            className={inputClass}
          />
          <FieldError id="delete-confirm-name-error" message={error?.field} />
          {error && !error.field ? (
            <div className="mt-3">
              <ErrorBox>{error.message}</ErrorBox>
            </div>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={textButton} onClick={close} disabled={pending}>
              Cancel
            </button>
            <button
              type="submit"
              className={DESTRUCTIVE_BUTTON}
              disabled={pending || !sameName(typed, name)}
              data-testid="delete-confirm"
            >
              {pending ? "Deleting…" : "Delete permanently"}
            </button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
