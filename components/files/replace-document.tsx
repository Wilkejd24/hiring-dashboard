"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { acceptsByName, DOCUMENT_ACCEPT, DOCUMENT_HINT } from "@/data/core/document-types";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { FORBIDDEN, sendFile } from "./send-file";
import { firstNameOf } from "@/data/core/first-name";

/** A button that opens the file picker for one document file. */
function PickFile({
  label,
  testId,
  className,
  onPick,
  children,
}: {
  label?: string;
  testId: string;
  className: string;
  onPick: (file: File) => void;
  children: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} aria-label={label} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={DOCUMENT_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={testId}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </>
  );
}

function refusal(result: { code: string; message: string }): string {
  return result.code === "forbidden" ? FORBIDDEN : result.message;
}

/**
 * "Replace" for one document: choose a file, confirm, done. The new file takes
 * the old one's place; if the upload is refused or fails, the old one stays.
 */
export function ReplaceDocumentButton({
  applicationId,
  applicantName,
  doc,
  label,
  className,
  onReplaced,
}: {
  applicationId: string;
  applicantName: string;
  doc: { id: string; fileName: string };
  label: string;
  className: string;
  onReplaced?: () => void;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useUnsavedGuard(file !== null && percent === null && error === null, "Discard the file you chose?");
  const firstName = firstNameOf(applicantName);

  function choose(chosen: File) {
    const check = acceptsByName(chosen.name, chosen.size);
    setError(check.ok ? null : check.message);
    setFile(chosen);
  }
  function close() {
    if (percent !== null) return;
    setFile(null);
    setError(null);
  }
  async function replace() {
    if (!file) return;
    setError(null);
    setPercent(0);
    const result = await sendFile(applicationId, file, setPercent, doc.id);
    setPercent(null);
    if (!result.ok) {
      setError(refusal(result.error));
      return;
    }
    setFile(null);
    onReplaced?.();
    router.refresh();
  }

  return (
    <>
      <PickFile label={label} testId="replace-file-input" className={className} onPick={choose}>
        Replace
      </PickFile>
      <Dialog open={file !== null} onClose={close} title={`Replace ${doc.fileName}?`} testId="replace-document-dialog">
        {file ? (
          <div>
            <p className="text-base break-words">
              <b>{file.name}</b> takes its place. The old file leaves {firstName}&apos;s profile, search and share links. The church keeps a copy
              for its records. An admin can erase it.
            </p>
            <p className="mt-1 text-sm text-text-muted">{DOCUMENT_HINT}</p>
            {error ? (
              <div className="mt-3">
                <ErrorBox>{error} Nothing was changed.</ErrorBox>
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className={`${textButton} max-[759px]:min-h-11`} onClick={close} disabled={percent !== null}>
                Cancel
              </button>
              <PickFile testId="replace-other-file-input" className={`${textButton} max-[759px]:min-h-11`} onPick={choose}>
                Choose another file
              </PickFile>
              <button
                type="button"
                className={primaryButton}
                disabled={percent !== null || !acceptsByName(file.name, file.size).ok}
                onClick={() => void replace()}
              >
                {percent === null ? "Replace" : `Uploading… ${percent}%`}
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

/** The Overview card's way to add a resume when there is none: choosing the file uploads it. */
export function AddResumeButton({ applicationId, className }: { applicationId: string; className: string }) {
  const router = useRouter();
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function add(file: File) {
    const check = acceptsByName(file.name, file.size);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(null);
    setPercent(0);
    const result = await sendFile(applicationId, file, setPercent);
    if (!result.ok) {
      setPercent(null);
      setError(refusal(result.error));
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-2">
      {percent === null ? (
        <PickFile testId="add-resume-input" className={className} onPick={(file) => void add(file)}>
          Add resume
        </PickFile>
      ) : (
        <p role="status" className="text-sm text-text-muted">
          Uploading… {percent}%
        </p>
      )}
      <p className="mt-1 text-sm text-text-muted">{DOCUMENT_HINT}</p>
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </div>
  );
}
