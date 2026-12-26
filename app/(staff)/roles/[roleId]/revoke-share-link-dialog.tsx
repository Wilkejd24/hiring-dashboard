"use client";

// The dialog that confirms revoking a committee link.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ShareLinkItem } from "@/data/access/share-links";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { revokeShareLinkAction } from "../share-link-actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** E03-REQ-21: revoke, after a confirmation. */
export function RevokeDialog({ link, onClose }: { link: ShareLinkItem; onClose: () => void }) {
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
        setProblem(COULD_NOT_SAVE);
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
