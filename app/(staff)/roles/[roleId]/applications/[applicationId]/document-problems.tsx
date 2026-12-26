"use client";

// The error boxes at the foot of the Documents card: refused files and failed saves.

import { ErrorBox } from "@/components/forms/form-messages";
import { textButton } from "@/components/controls/styles";
import type { Refused } from "./use-document-uploads";

export function DocumentProblems({
  refused,
  onDismissRefused,
  resumeFailed,
  storageFailed,
  actionError,
}: {
  refused: Refused[];
  onDismissRefused: () => void;
  resumeFailed: boolean;
  storageFailed: boolean;
  actionError: string | null;
}) {
  return (
    <div aria-live="polite" className="mt-2 flex flex-col gap-2 empty:hidden">
      {refused.length > 0 ? (
        <div data-testid="refused-files">
          <ErrorBox>
            <p className="font-semibold">
              {refused.length === 1 ? "1 file wasn't attached:" : `${refused.length} files weren't attached:`}
            </p>
            <ul className="mt-1 list-disc pl-5">
              {refused.map((r) => (
                <li key={r.key}>
                  <b className="break-all">{r.name}</b>: {r.cause}
                </li>
              ))}
            </ul>
            <button type="button" className={`${textButton} mt-1 px-0`} onClick={onDismissRefused}>
              Dismiss
            </button>
          </ErrorBox>
        </div>
      ) : null}
      {resumeFailed ? (
        <div data-testid="resume-upload-failed">
          <ErrorBox>The candidate was added, but the resume wasn&apos;t saved. Upload it again below.</ErrorBox>
        </div>
      ) : null}
      {storageFailed ? (
        <div data-testid="storage-failed">
          <ErrorBox>
            <b>Upload failed.</b> File storage didn&apos;t accept the files, so nothing was saved. Try again in a few minutes.
          </ErrorBox>
        </div>
      ) : null}
      {actionError ? <ErrorBox>{actionError}</ErrorBox> : null}
    </div>
  );
}
