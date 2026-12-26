"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDay } from "@/components/formatting/format";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { eraseDocumentAction } from "./document-actions";
import { FORBIDDEN } from "@/components/files/send-file";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

export type RemovedFile = { id: string; fileName: string; removedAt: Date };

/** Admins only: the removed and replaced files, folded away, each with "Erase for good". */
export function RemovedFiles({ applicantName, files, onErased }: { applicantName: string; files: RemovedFile[]; onErased: () => void }) {
  const router = useRouter();
  const [erasing, setErasing] = useState<RemovedFile | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    setErasing(null);
    setError(null);
  }
  async function erase() {
    if (!erasing) return;
    setPending(true);
    setError(null);
    const result = await eraseDocumentAction(erasing.id).catch(() => null);
    setPending(false);
    if (result?.ok) {
      setErasing(null);
      onErased();
      router.refresh();
      return;
    }
    setError(result?.error.code === "forbidden" && !result.error.message ? FORBIDDEN : (result?.error.message ?? COULD_NOT_SAVE));
  }

  if (files.length === 0) return null;
  return (
    <details className="mt-3 text-sm" data-testid="removed-files">
      <summary className="cursor-pointer py-1 font-semibold text-text-muted max-[759px]:min-h-11 max-[759px]:py-3">
        Removed files · {files.length}
      </summary>
      <ul>
        {files.map((file) => (
          <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-divider py-1 last:border-b-0" data-testid="removed-file-row">
            <span className="break-all">
              {file.fileName} <span className="text-text-muted">· removed {formatDay(file.removedAt)}</span>
            </span>
            <button type="button" className={`${textButton} max-[759px]:min-h-11`} onClick={() => setErasing(file)} aria-label={`Erase ${file.fileName} for good`}>
              Erase for good
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={erasing !== null} onClose={close} title={erasing ? `Erase "${erasing.fileName}" for good?` : ""} testId="erase-document-dialog">
        {erasing ? (
          <div>
            <p className="text-base break-words">
              The file and its text are deleted from {applicantName}&apos;s records. This can&apos;t be undone.
            </p>
            {error ? (
              <div className="mt-3">
                <ErrorBox>{error}</ErrorBox>
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className={`${textButton} max-[759px]:min-h-11`} onClick={close} disabled={pending}>
                Cancel
              </button>
              <button type="button" className={primaryButton} disabled={pending} onClick={() => void erase()}>
                {pending ? "Erasing…" : "Erase for good"}
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </details>
  );
}
