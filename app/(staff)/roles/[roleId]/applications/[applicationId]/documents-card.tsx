"use client";

import { Card } from "@/components/display/card";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { DOCUMENT_ACCEPT, DOCUMENT_HINT, formatFileSize, isSearchableType } from "@/data/core/document-types";
import { formatDay } from "@/components/formatting/format";
import { Dialog } from "@/components/dialogs/dialog";
import { secondaryButton, textButton } from "@/components/controls/styles";
import { DocumentProblems } from "./document-problems";
import { DocumentViewer, type ViewerDocument } from "@/components/files/document-viewer";
import { NotSearchableBadge } from "./not-searchable-badge";
import { downloadDocument } from "@/components/files/overview-document";
import { RemoveDocumentForm } from "./remove-document-form";
import { RemovedFiles, type RemovedFile } from "./removed-files";
import { ReplaceDocumentButton } from "@/components/files/replace-document";
import { useDocumentUploads } from "./use-document-uploads";
import { firstNameOf } from "@/data/core/first-name";

export type CardDocument = ViewerDocument & {
  uploadedAt: Date;
  /** Story 2.5: `not_searchable` shows the badge (E02-UX-39). */
  textStatus?: "pending" | "searchable" | "not_searchable" | null;
};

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
  removed = [],
}: {
  applicationId: string;
  applicantName: string;
  documents: CardDocument[];
  canManage: boolean;
  /** E02-REQ-11: the resume chosen on Add candidate could not be stored. */
  resumeUploadFailed: boolean;
  /** Removed and replaced files; only admins are given any. */
  removed?: RemovedFile[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const nameButtons = useRef(new Map<string, HTMLButtonElement>());
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  const [removing, setRemoving] = useState<CardDocument | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { uploading, refused, setRefused, storageFailed, resumeFailed, uploadAll } = useDocumentUploads({ applicationId, resumeUploadFailed, setMessage, router });

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  async function download(doc: ViewerDocument) {
    setActionError(null);
    const failed = await downloadDocument(doc);
    if (failed !== null) setActionError(failed);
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
    <Card
      className={dragging ? "border-brand!" : ""}
      data-testid="documents-card"
      title={<span data-testid="documents-heading">Documents · {documents.length}</span>}
      actions={
        canManage ? (
          <button type="button" className={secondaryButton} onClick={() => input.current?.click()}>
            Upload
          </button>
        ) : null
      }
      {...dropProps}
    >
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

      {documents.length === 0 && uploading.length === 0 ? <EmptyState icon={<Inbox size={20} />} title="No documents yet." /> : null}
      <ul className="mt-1">
        {documents.map((doc, i) => (
          <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-divider py-2 last:border-b-0" data-testid="document-row">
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
              <span className="text-sm text-text-muted">
                {formatFileSize(doc.sizeBytes)} · {formatDay(doc.uploadedAt)}
              </span>
              <button type="button" className={textButton} onClick={() => void download(doc)} aria-label={`Download ${doc.fileName}`}>
                Download
              </button>
              {canManage ? (
                <ReplaceDocumentButton
                  applicationId={applicationId}
                  applicantName={applicantName}
                  doc={doc}
                  label={`Replace ${doc.fileName}`}
                  className={`${textButton} max-[759px]:min-h-11`}
                  onReplaced={() => setMessage("Document replaced")}
                />
              ) : null}
              {canManage ? (
                <button type="button" className={textButton} onClick={() => setRemoving(doc)} aria-label={`Remove ${doc.fileName}`}>
                  Remove
                </button>
              ) : null}
            </span>
          </li>
        ))}
        {uploading.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-2 border-b border-divider py-2 last:border-b-0" data-testid="upload-row">
            <span className="break-all">{row.name}</span>
            <span className="text-sm text-text-muted">Uploading… {row.percent}%</span>
          </li>
        ))}
      </ul>

      {canManage ? (
        <div
          className={`mt-2.5 rounded-lg border-2 border-dashed px-3 py-3.5 text-center text-sm text-text-muted ${dragging ? "border-brand bg-surface" : "border-divider bg-porcelain"}`}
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

      <RemovedFiles applicantName={applicantName} files={removed} onErased={() => setMessage("File erased")} />
      <DocumentProblems
        refused={refused}
        onDismissRefused={() => setRefused([])}
        resumeFailed={resumeFailed}
        storageFailed={storageFailed}
        actionError={actionError}
      />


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
            applicantFirstName={firstNameOf(applicantName)}
            onCancel={() => setRemoving(null)}
            onRemoved={() => {
              setRemoving(null);
              setMessage("Document removed");
              router.refresh();
            }}
          />
        ) : null}
      </Dialog>
    </Card>
  );
}
