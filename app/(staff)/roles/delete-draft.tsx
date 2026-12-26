"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Trash2 } from "@/components/icons/icons";
import { button, iconButton } from "@/components/controls/styles";
import { forgetKept } from "@/components/unsaved-work/kept-copies";
import { deleteDraftRoleAction } from "./role-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";

const DELETED_MESSAGE = "Draft deleted";

/**
 * The one confirmation before a Draft role is deleted, for the Roles list and
 * the draft's own menu. The server checks everything again. A refusal stays in
 * the dialog in its own words.
 */
export function DeleteDraftDialog({
  roleId,
  title,
  open,
  onClose,
  onDeleted,
}: {
  roleId: string;
  title: string;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startDelete] = useTransition();

  function close() {
    setError(null);
    onClose();
  }

  function confirm() {
    setError(null);
    startDelete(async () => {
      const result = await deleteDraftRoleAction(roleId);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      // Unsaved setup typing kept on this device goes with the role.
      forgetKept(`role:${roleId}:`);
      onDeleted();
    });
  }

  return (
    <Dialog open={open} onClose={close} title="Delete draft" testId="delete-draft-dialog">
      <p className="text-base break-words">Delete the draft &quot;{title}&quot;? This can&apos;t be undone.</p>
      {error ? (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={button({ variant: "secondary" })} onClick={close}>
          Cancel
        </button>
        <button type="button" className={button({ variant: "danger" })} onClick={confirm} disabled={pending}>
          {pending ? "Delete draft…" : "Delete draft"}
        </button>
      </div>
    </Dialog>
  );
}

/** The quiet delete control on a Draft row of the Roles list. */
export function DeleteDraftButton({ roleId, title }: { roleId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className={`${iconButton({ variant: "ghost" })} text-text-muted`} onClick={() => setOpen(true)} data-testid="delete-draft">
        <Trash2 size={18} />
        <span className="sr-only">Delete draft {title}</span>
      </button>
      <DeleteDraftDialog
        roleId={roleId}
        title={title}
        open={open}
        onClose={() => setOpen(false)}
        onDeleted={() => {
          announceSaved(DELETED_MESSAGE);
          router.refresh();
        }}
      />
    </>
  );
}

/** Says "Draft deleted" after deleting from the draft's own page, then cleans the address. Render after `SavedMessage`. */
export function DraftDeletedNotice() {
  const router = useRouter();
  useEffect(() => {
    announceSaved(DELETED_MESSAGE);
    router.replace("/roles", { scroll: false });
  }, [router]);
  return null;
}
