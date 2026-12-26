"use client";

import { useEffect, useRef, useState } from "react";
import { acceptsByName, DOCUMENT_ACCEPT, DOCUMENT_HINT, formatFileSize } from "@/data/core/document-types";
import type { TaskView } from "@/data/hiring/onboarding-view";
import { discardCompanyFileAction } from "../../../../settings/onboarding/actions";
import { uploadCompanyFile } from "../../../../settings/onboarding/[id]/company-file-upload";
import { FieldError } from "@/components/forms/form-messages";
import { secondaryButton, textButton } from "@/components/controls/styles";

/**
 * The "File to read" field of this person's task dialog, so a file can be attached to a task already copied to a
 * hire. It stays mounted while `shown` is false: what was uploaded is only let go when the dialog closes.
 */
export function TaskFileField({
  shown,
  current,
  disabled,
  error,
  onChange,
  onBusy,
}: {
  shown: boolean;
  current: TaskView["file"];
  disabled: boolean;
  error: string | undefined;
  onChange: (fileId: string | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [file, setFile] = useState(current);
  const [uploading, setUploading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The server keeps a file some task uses, so letting go of every upload on close only drops the unused ones.
  const uploaded = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const id of uploaded.current) void discardCompanyFileAction(id).catch(() => undefined);
    },
    [],
  );

  async function choose(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    input.value = "";
    if (!chosen) return;
    const check = acceptsByName(chosen.name, chosen.size);
    if (!check.ok) return setFailed(check.message);
    setFailed(null);
    setUploading(check.fileName);
    onBusy(true);
    try {
      const result = await uploadCompanyFile(chosen);
      if (result.ok) {
        uploaded.current.push(result.data.id);
        setFile(result.data);
        onChange(result.data.id);
      } else setFailed(result.error.fields?.file ?? result.error.message);
    } catch {
      setFailed("Couldn't reach the dashboard. Check your connection and try again.");
    }
    setUploading(null);
    onBusy(false);
  }

  if (!shown) return null;
  return (
    <div className="mt-3" data-testid="onboarding-task-file">
      <p className="mb-1 text-sm font-semibold">File to read</p>
      {file ? (
        <p className="flex flex-wrap items-center gap-2 text-base">
          <a href={`/settings/onboarding/files/${file.id}`} target="_blank" rel="noreferrer" className="break-all underline">
            {file.fileName}
          </a>
          <span className="text-sm tabular-nums text-text-muted">{formatFileSize(file.byteSize)}</span>
          <button
            type="button"
            className={textButton}
            disabled={disabled}
            onClick={() => {
              setFile(null);
              onChange(null);
            }}
          >
            Remove file
          </button>
        </p>
      ) : (
        <p className="text-sm text-text-muted">No file attached. Without a file or written details, the new hire can&apos;t tick this.</p>
      )}
      <label htmlFor="task-file-input" className={`${secondaryButton} mt-2 inline-block cursor-pointer`}>
        {file ? "Replace file" : "Attach a file"}
      </label>
      <input id="task-file-input" type="file" accept={DOCUMENT_ACCEPT} className="sr-only" disabled={disabled} onChange={(e) => void choose(e.target)} />
      <p className="mt-1 text-sm text-text-muted">{DOCUMENT_HINT}</p>
      {uploading ? (
        <p role="status" className="mt-1 text-sm">
          Uploading {uploading}…
        </p>
      ) : null}
      <FieldError id="task-companyFileId-error" message={failed ?? error} />
    </div>
  );
}
