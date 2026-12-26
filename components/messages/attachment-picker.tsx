"use client";

import { useEffect, useRef, useState } from "react";
import type { AttachableFile } from "@/data/access/messages";
import { fileSizeLabel, MAX_ATTACHMENTS, MAX_ATTACHMENTS_BYTES, type AttachmentRef } from "@/data/comms/attachment-limits";
import { acceptsByName, DOCUMENT_ACCEPT } from "@/data/core/document-types";
import { attachableFilesAction } from "@/app/(staff)/roles/message-actions";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { secondaryButton, textButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";

// Choosing the files a message carries, and uploading one to add to them.

const keyOf = (f: AttachmentRef) => `${f.source}:${f.id}`;

/**
 * Attach files: this candidate's documents, the company files, or one uploaded here (which becomes one of the
 * candidate's documents, with the same type and size checks).
 */
export function AttachmentPicker({
  applicationId,
  chosen,
  onChange,
  disabled,
  onUploading,
  error,
}: {
  applicationId: string;
  chosen: AttachmentRef[];
  onChange: (next: AttachmentRef[]) => void;
  disabled?: boolean;
  onUploading: (busy: boolean) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<AttachableFile[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // The latest selection, for the upload that finishes after it may have changed.
  const current = useRef(chosen);
  useEffect(() => {
    current.current = chosen;
  }, [chosen]);

  async function load() {
    try {
      setAvailable(await attachableFilesAction(applicationId));
    } catch {
      setProblem(CONNECTION);
    }
  }

  function toggle(file: AttachableFile) {
    const on = chosen.some((c) => keyOf(c) === keyOf(file));
    onChange(on ? chosen.filter((c) => keyOf(c) !== keyOf(file)) : [...chosen, { source: file.source, id: file.id }]);
  }

  async function upload(file: File) {
    setProblem(null);
    const check = acceptsByName(file.name, file.size);
    if (!check.ok) return setProblem(check.message);
    if (file.size > MAX_ATTACHMENTS_BYTES) return setProblem("Too big to attach: 15 MB or less.");
    setUploading(true);
    onUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/applications/${applicationId}/documents`, { method: "POST", body: form });
      const result = (await response.json()) as { ok: true; data: { documentId: string } } | { ok: false; error: { message: string } };
      if (!result.ok) return setProblem(result.error.message);
      await load();
      if (current.current.length < MAX_ATTACHMENTS) onChange([...current.current, { source: "document", id: result.data.documentId }]);
    } catch {
      setProblem(CONNECTION);
    } finally {
      setUploading(false);
      onUploading(false);
    }
  }

  if (!open) {
    return (
      <div>
        <button
          type="button"
          className={textButton}
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            void load();
          }}
        >
          Attach files
        </button>
      </div>
    );
  }

  const total = (available ?? []).filter((f) => chosen.some((c) => keyOf(c) === keyOf(f))).reduce((sum, f) => sum + f.sizeBytes, 0);
  const group = (source: AttachableFile["source"], title: string) => {
    const files = (available ?? []).filter((f) => f.source === source);
    if (files.length === 0) return null;
    return (
      <div>
        <p className="text-[13px] font-semibold text-text-muted">{title}</p>
        <ul>
          {files.map((f) => {
            const on = chosen.some((c) => keyOf(c) === keyOf(f));
            return (
              <li key={keyOf(f)}>
                <label className="flex items-center gap-1.5 py-1 text-base max-[759px]:min-h-11">
                  <input type="checkbox" checked={on} disabled={disabled || (!on && chosen.length >= MAX_ATTACHMENTS)} onChange={() => toggle(f)} />
                  <span className="min-w-0 break-all">{f.fileName}</span>
                  <span className="whitespace-nowrap text-[13px] text-text-muted">{fileSizeLabel(f.sizeBytes)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <fieldset data-testid="attachment-picker">
      <legend className="eyebrow">Attach files</legend>
      <div className="mt-1 flex max-h-48 flex-col gap-2 overflow-y-auto">
        {available === null && !problem ? <p className="text-sm text-text-muted">Loading files…</p> : null}
        {available?.length === 0 ? <p className="text-sm text-text-muted">No files yet. Upload one.</p> : null}
        {group("document", "This candidate's documents")}
        {group("company", "Company files")}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept={DOCUMENT_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload a file to attach"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <button type="button" className={secondaryButton} disabled={disabled || uploading} onClick={() => input.current?.click()}>
          {uploading ? "Uploading…" : "Upload a file"}
        </button>
        <span className="text-[13px] text-text-muted">
          {chosen.length > 0 ? `${chosen.length} chosen, ${fileSizeLabel(total)} of 15 MB` : `Up to ${MAX_ATTACHMENTS} files, 15 MB together`}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-text-muted">An uploaded file is also kept in this candidate&apos;s documents.</p>
      {problem ? <ErrorBox>{problem}</ErrorBox> : null}
      <FieldError id="message-attachments-error" message={error} />
    </fieldset>
  );
}
