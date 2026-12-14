"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useId, useRef, useState, type DragEvent } from "react";
import { acceptsByName, DOCUMENT_ACCEPT, DOCUMENT_HINT, formatFileSize, isSearchableType } from "@/src/core/document-types";
import type { ActionResult } from "@/src/core/result";
import { formatDay } from "../../../../format";
import { Dialog, ErrorBox, primaryButton, secondaryButton, textButton } from "../../../ui";
import { documentLinkAction, removeDocumentAction } from "./document-actions";
import { DocumentViewer, type ViewerDocument } from "./document-viewer";

export type CardDocument = ViewerDocument & {
  uploadedAt: Date;
  /** Story 2.5: `not_searchable` shows the badge (E02-UX-39). */
  textStatus?: "pending" | "searchable" | "not_searchable" | null;
};

type Uploading = { key: string; name: string; percent: number };
type Refused = { key: string; name: string; cause: string };

const NETWORK_FAILED = "Couldn't upload. Check your connection and try again.";
const FORBIDDEN = "Only the hiring manager can do that.";

/** Sends one file alone, reporting its progress (E02-REQ-60, E02-UX-41). */
function sendFile(applicationId: string, file: File, onProgress: (percent: number) => void): Promise<ActionResult<unknown>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/applications/${applicationId}/documents`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => {
      const body = xhr.response as ActionResult<unknown> | null;
      resolve(body && typeof body === "object" && "ok" in body ? body : { ok: false, error: { code: "network", message: NETWORK_FAILED } });
    };
    xhr.onerror = () => resolve({ ok: false, error: { code: "network", message: NETWORK_FAILED } });
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

let nextKey = 0;

/**
 * The profile's Documents card (E02-UX-38..43, 49..51): a drop target and an
 * Upload picker for the hiring manager, one progress row per file, one
 * error listing every refused file, the viewer, Download and Remove.
 */
export function DocumentsCard({
  applicationId,
  applicantName,
  documents,
  canManage,
  resumeUploadFailed,
}: {
  applicationId: string;
  applicantName: string;
  documents: CardDocument[];
  canManage: boolean;
  /** E02-REQ-11: the resume chosen on Add candidate could not be stored. */
  resumeUploadFailed: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const nameButtons = useRef(new Map<string, HTMLButtonElement>());
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [refused, setRefused] = useState<Refused[]>([]);
  const [storageFailed, setStorageFailed] = useState(false);
  const [resumeFailed, setResumeFailed] = useState(resumeUploadFailed);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  const [removing, setRemoving] = useState<CardDocument | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  async function uploadAll(files: File[]) {
    if (files.length === 0) return;
    setStorageFailed(false);
    setResumeFailed(false);
    const accepted: { file: File; key: string }[] = [];
    const early: Refused[] = [];
    for (const file of files) {
      const check = acceptsByName(file.name, file.size);
      const key = `f${nextKey++}`;
      if (check.ok) accepted.push({ file, key });
      else early.push({ key, name: file.name, cause: check.message });
    }
    if (early.length) setRefused((r) => [...r, ...early]);
    if (accepted.length === 0) return;
    setUploading((u) => [...u, ...accepted.map(({ file, key }) => ({ key, name: file.name, percent: 0 }))]);

    // One request per file, one after another, so documents keep the order they were chosen in.
    const results: { file: File; key: string; result: ActionResult<unknown> }[] = [];
    for (const { file, key } of accepted) {
      const result = await sendFile(applicationId, file, (percent) =>
        setUploading((u) => u.map((row) => (row.key === key ? { ...row, percent } : row))),
      );
      results.push({ file, key, result });
    }

    let stored = 0;
    let storageDown = false;
    const late: Refused[] = [];
    for (const { file, key, result } of results) {
      if (result.ok) stored += 1;
      else if (result.error.code === "storage_failed") storageDown = true;
      else late.push({ key, name: file.name, cause: result.error.code === "forbidden" ? FORBIDDEN : result.error.message });
    }
    const done = new Set(accepted.map((a) => a.key));
    // The progress rows give way to the stored rows when the refreshed list arrives.
    startTransition(() => {
      setUploading((u) => u.filter((row) => !done.has(row.key)));
      if (late.length) setRefused((r) => [...r, ...late]);
      if (storageDown) setStorageFailed(true);
      if (stored > 0) {
        setMessage(stored === 1 ? "1 document uploaded" : `${stored} documents uploaded`);
        router.refresh();
      }
    });
  }

  async function download(doc: ViewerDocument) {
    setActionError(null);
    const result = await documentLinkAction(doc.id, "attachment").catch(() => null);
    if (!result?.ok) {
      setActionError(result?.error.message ?? "Couldn't open this document. Try again.");
      return;
    }
    // Starts the download at once; the page never shows the link (E02-UX-47).
    const a = document.createElement("a");
    a.href = result.data.url;
    a.download = doc.fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function closeViewer() {
    const doc = viewing === null ? null : documents[viewing];
    setViewing(null);
    if (doc) requestAnimationFrame(() => nameButtons.current.get(doc.id)?.focus());
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (canManage) void uploadAll([...e.dataTransfer.files]);
  };
  const dropProps = canManage
    ? {
        onDragOver: (e: DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop,
      }
    : {};

  return (
    <div
      className={`order-2 rounded-lg border bg-white p-5 ${dragging ? "border-terracotta" : "border-alabaster"}`}
      data-testid="documents-card"
      {...dropProps}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="m-0" data-testid="documents-heading">
          Documents · {documents.length}
        </h4>
        {canManage ? (
          <button type="button" className={secondaryButton} onClick={() => input.current?.click()}>
            Upload
          </button>
        ) : null}
      </div>
      {canManage ? (
        <input
          ref={input}
          type="file"
          multiple
          accept={DOCUMENT_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose files to upload"
          data-testid="document-file-input"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void uploadAll(files);
          }}
        />
      ) : null}

      {documents.length === 0 && uploading.length === 0 ? <p className="mt-2 text-sm text-[#6d6a66]">No documents yet.</p> : null}
      <ul className="mt-1">
        {documents.map((doc, i) => (
          <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster py-2 last:border-b-0" data-testid="document-row">
            <button
              type="button"
              ref={(el) => {
                if (el) nameButtons.current.set(doc.id, el);
                else nameButtons.current.delete(doc.id);
              }}
              className="text-left font-semibold break-all text-espresso underline underline-offset-4"
              onClick={() => setViewing(i)}
            >
              {doc.fileName}
            </button>
            <span className="flex flex-wrap items-center gap-1">
              {doc.textStatus === "not_searchable" || !isSearchableType(doc.mediaType) ? <NotSearchableBadge /> : null}
              <span className="text-sm text-[#6d6a66]">
                {formatFileSize(doc.sizeBytes)} · {formatDay(doc.uploadedAt)}
              </span>
              <button type="button" className={textButton} onClick={() => void download(doc)} aria-label={`Download ${doc.fileName}`}>
                Download
              </button>
              {canManage ? (
                <button type="button" className={textButton} onClick={() => setRemoving(doc)} aria-label={`Remove ${doc.fileName}`}>
                  Remove
                </button>
              ) : null}
            </span>
          </li>
        ))}
        {uploading.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-2 border-b border-alabaster py-2 last:border-b-0" data-testid="upload-row">
            <span className="break-all">{row.name}</span>
            <span className="text-sm text-[#6d6a66]">Uploading… {row.percent}%</span>
          </li>
        ))}
      </ul>

      {canManage ? (
        <div
          className={`mt-2.5 rounded-lg border-2 border-dashed px-3 py-3.5 text-center text-sm text-[#6d6a66] ${dragging ? "border-terracotta bg-white" : "border-alabaster bg-porcelain"}`}
          data-testid="drop-target"
        >
          Drop files here or{" "}
          <button type="button" className="font-semibold text-charcoal underline underline-offset-4" onClick={() => input.current?.click()}>
            choose files
          </button>
          <br />
          <span className="text-[13px] font-semibold">{DOCUMENT_HINT}</span>
        </div>
      ) : null}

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
              <button type="button" className={`${textButton} mt-1 px-0`} onClick={() => setRefused([])}>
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

      <p role="status" aria-live="polite" className={message ? "fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-md bg-charcoal px-4 py-2 text-sm text-white" : "sr-only"}>
        {message}
      </p>

      {viewing !== null && documents[viewing] ? (
        <DocumentViewer
          documents={documents}
          index={viewing}
          applicantName={applicantName}
          onIndex={setViewing}
          onClose={closeViewer}
          onDownload={(doc) => void download(doc)}
        />
      ) : null}

      <Dialog open={removing !== null} onClose={() => setRemoving(null)} title={removing ? `Remove ${removing.fileName}?` : ""} testId="remove-document-dialog">
        {removing ? (
          <RemoveDocumentForm
            doc={removing}
            applicantFirstName={applicantName.trim().split(/\s+/)[0] ?? applicantName}
            onCancel={() => setRemoving(null)}
            onRemoved={() => {
              setRemoving(null);
              setMessage("Document removed");
              router.refresh();
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

const NOT_SEARCHABLE_TIP = "We couldn't read text in this file, so search won't find words in it.";

/** E02-UX-39, 39a: the badge, with its explanation on hover, keyboard focus and tap. */
function NotSearchableBadge() {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  return (
    <span className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="inline-block rounded-full border border-charcoal px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-charcoal enabled:hover:bg-alabaster"
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        data-testid="not-searchable"
      >
        Not searchable
      </button>
      {open ? (
        <span
          id={tipId}
          role="tooltip"
          className="absolute top-full left-0 z-10 mt-1 w-64 rounded-md bg-charcoal px-3 py-2 text-[13px] font-semibold text-white shadow-lg"
        >
          {NOT_SEARCHABLE_TIP}
        </span>
      ) : null}
    </span>
  );
}

function RemoveDocumentForm({
  doc,
  applicantFirstName,
  onCancel,
  onRemoved,
}: {
  doc: CardDocument;
  applicantFirstName: string;
  onCancel: () => void;
  onRemoved: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <p className="text-base">
        It disappears from {applicantFirstName}&apos;s profile and the document count. The church keeps a copy for its records, and the history
        shows the removal.
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={pending}
          onClick={async () => {
            setPending(true);
            setError(null);
            const result = await removeDocumentAction(doc.id).catch(() => null);
            setPending(false);
            if (result?.ok) onRemoved();
            else setError(result?.error.code === "forbidden" ? FORBIDDEN : (result?.error.message ?? "Couldn't save. Check your connection and try again."));
          }}
        >
          {pending ? "Remove…" : "Remove"}
        </button>
      </div>
    </div>
  );
}
