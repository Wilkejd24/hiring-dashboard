"use client";

import { useEffect, useRef, useState } from "react";
import { formatFileSize, isPreviewable, isWordPreview } from "@/data/core/document-types";
import { secondaryButton } from "@/components/controls/styles";
import { documentLinkAction } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/document-actions";
import { Opening } from "./opening";
import { WordDocument } from "./word-document";

export type ViewerDocument = { id: string; fileName: string; mediaType: string; sizeBytes: number };

type Link = { id: string; url: string | null };

/**
 * The document viewer (E02-UX-44..47): over the page, 1000px by 88% of the
 * viewport (full screen on a phone). PDFs show in a frame and images in an
 * img, and a `.docx` is drawn in a frame of its own, from a 5-minute inline
 * link asked for when the document is shown. Other Word, OpenDocument and
 * text files offer Download only. Esc closes; the arrow keys step
 * between documents; focus returns to the document name on close.
 */
export function DocumentViewer({
  documents,
  index,
  applicantName,
  onIndex,
  onClose,
  onDownload,
}: {
  documents: ViewerDocument[];
  index: number;
  applicantName: string;
  onIndex: (index: number) => void;
  onClose: () => void;
  onDownload: (doc: ViewerDocument) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const doc = documents[index];
  const previewable = isPreviewable(doc.mediaType);
  const [link, setLink] = useState<Link | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (!previewable) return;
    let current = true;
    documentLinkAction(doc.id, "inline").then(
      (result) => {
        if (current) setLink({ id: doc.id, url: result.ok ? result.data.url : null });
      },
      () => {
        if (current) setLink({ id: doc.id, url: null });
      },
    );
    return () => {
      current = false;
    };
  }, [doc.id, previewable]);

  const step = (delta: number) => {
    if (documents.length < 2) return;
    onIndex((index + delta + documents.length) % documents.length);
  };
  const shown = link && link.id === doc.id ? link : null;

  return (
    <dialog
      ref={ref}
      aria-label={doc.fileName}
      data-testid="document-viewer"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          step(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          step(1);
        }
      }}
      className="m-auto flex h-full max-h-full w-full max-w-full flex-col overflow-hidden bg-surface p-0 text-charcoal backdrop:bg-backdrop-viewer md:h-[88vh] md:w-[min(1000px,calc(100%-2rem))] md:rounded-[10px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="min-w-0">
          <b className="break-all">{doc.fileName}</b>{" "}
          <span className="text-sm text-text-muted" data-testid="viewer-position">
            · {index + 1} of {documents.length} · {applicantName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={secondaryButton} aria-label="Previous document" onClick={() => step(-1)} disabled={documents.length < 2}>
            ←
          </button>
          <button type="button" className={secondaryButton} aria-label="Next document" onClick={() => step(1)} disabled={documents.length < 2}>
            →
          </button>
          <button type="button" className={secondaryButton} onClick={() => onDownload(doc)}>
            Download
          </button>
          <button type="button" className={secondaryButton} aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-porcelain">
        {!previewable ? (
          <div className="p-8 text-center" data-testid="viewer-no-preview">
            <p className="text-base">Preview isn&apos;t available for this file type.</p>
            <p className="mt-1 text-sm text-text-muted">{formatFileSize(doc.sizeBytes)}</p>
            <button type="button" className={`${secondaryButton} mt-4`} onClick={() => onDownload(doc)}>
              Download
            </button>
          </div>
        ) : !shown ? (
          <Opening fileName={doc.fileName} />
        ) : !shown.url ? (
          <p role="alert" className="p-8 text-base">
            Couldn&apos;t open this document. Try Download.
          </p>
        ) : isWordPreview(doc.mediaType) ? (
          <WordDocument key={shown.url} url={shown.url} fileName={doc.fileName} onDownload={() => onDownload(doc)} className="flex h-full w-full self-stretch" />
        ) : doc.mediaType === "application/pdf" ? (
          <iframe key={shown.url} src={shown.url} title={doc.fileName} className="h-full w-full border-0 bg-white" data-testid="viewer-pdf" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link; never optimized or cached
          <img key={shown.url} src={shown.url} alt={doc.fileName} className="max-h-full max-w-full object-contain" data-testid="viewer-image" />
        )}
      </div>
    </dialog>
  );
}
