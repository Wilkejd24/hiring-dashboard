"use client";

// The task dialog's "File to read": the attached file, and attaching or replacing it.

import type { RefObject } from "react";
import { DOCUMENT_ACCEPT, DOCUMENT_HINT, formatFileSize } from "@/data/core/document-types";
import { FieldError } from "@/components/forms/form-messages";
import { secondaryButton, textButton } from "@/components/controls/styles";

export type UploadState = { status: "idle" } | { status: "uploading"; name: string } | { status: "error"; message: string };

type Props = {
  file: { id: string; fileName: string; byteSize: number } | null;
  upload: UploadState;
  busy: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onChoose: (file: File | undefined) => Promise<void>;
  onRemove: () => void;
};

export function CompanyFileField({ file, upload, busy, inputRef, onChoose, onRemove }: Props) {
  return (
    <div data-testid="task-file">
      <p className="eyebrow">File to read</p>
      {file ? (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-base">
          <span className="break-all" data-testid="task-file-name">
            <a href={`/settings/onboarding/files/${file.id}`} target="_blank" rel="noreferrer" className="underline">
              {file.fileName}
            </a>
          </span>
          <span className="text-sm tabular-nums text-text-muted">{formatFileSize(file.byteSize)}</span>
          <button type="button" className={textButton} disabled={busy} onClick={onRemove}>
            Remove file
          </button>
        </p>
      ) : (
        <p className="mt-1 text-sm text-text-muted">No file attached yet. Attach it before you use this template.</p>
      )}
      <label htmlFor="task-file-input" className={`${secondaryButton} mt-2 inline-block cursor-pointer`}>
        {file ? "Replace file" : "Attach a file"}
      </label>
      <input
        id="task-file-input"
        ref={inputRef}
        type="file"
        accept={DOCUMENT_ACCEPT}
        className="sr-only"
        disabled={busy}
        onChange={(e) => void onChoose(e.target.files?.[0])}
      />
      <p className="mt-1 text-sm text-text-muted">{DOCUMENT_HINT}</p>
      {upload.status === "uploading" ? (
        <p role="status" className="mt-1 text-sm">
          Uploading {upload.name}…
        </p>
      ) : null}
      {upload.status === "error" ? <FieldError id="task-file-error" message={upload.message} /> : null}
    </div>
  );
}
