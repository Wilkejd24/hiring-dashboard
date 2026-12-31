"use client";

import { Card } from "@/components/display/card";
import { useEffect, useState } from "react";
import { formatFileSize, isWordPreview } from "@/data/core/document-types";
import { secondaryButton } from "@/components/controls/styles";
import { documentLinkAction } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/document-actions";
import { DocumentViewer, type ViewerDocument } from "./document-viewer";
import { AddResumeButton, ReplaceDocumentButton } from "./replace-document";
import { WordDocument } from "./word-document";

/** Downloads one document; returns what to tell the person when it fails. */
export async function downloadDocument(doc: ViewerDocument): Promise<string | null> {
  const result = await documentLinkAction(doc.id, "attachment").catch(() => null);
  if (!result?.ok) return result?.error.message ?? "Couldn't open this document. Try again.";
  const a = document.createElement("a");
  a.href = result.data.url;
  a.download = doc.fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return null;
}

/**
 * E07-REQ-22: the first document (the resume, when there is one) with Open,
 * so a reviewer reads it from the first screen. Open uses the same viewer as
 * the Documents card; the rest of the documents are on the Application tab.
 */
/** E07-REQ-114: a PDF or `.docx` shows inline from 1100px wide; the link is asked for only then. */
function InlineResume({ doc, onDownload }: { doc: ViewerDocument; onDownload: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1100px)");
    let current = true;
    const load = () => {
      if (!wide.matches || url) return;
      documentLinkAction(doc.id, "inline").then(
        (result) => {
          if (current && result.ok) setUrl(result.data.url);
        },
        () => {},
      );
    };
    load();
    wide.addEventListener("change", load);
    return () => {
      current = false;
      wide.removeEventListener("change", load);
    };
  }, [doc.id, url]);
  if (!url) return null;
  if (isWordPreview(doc.mediaType)) {
    return (
      <WordDocument
        url={url}
        fileName={doc.fileName}
        onDownload={onDownload}
        className="mt-3 hidden h-[min(80vh,900px)] min-h-[640px] w-full rounded-md border border-divider bg-porcelain min-[1100px]:flex"
      />
    );
  }
  return (
    <iframe
      src={url}
      title={doc.fileName}
      data-testid="overview-pdf-frame"
      className="mt-3 hidden h-[min(80vh,900px)] min-h-[640px] w-full rounded-md border border-divider min-[1100px]:block"
    />
  );
}

export function OverviewDocument({
  applicationId,
  documents,
  applicantName,
  canManage,
}: {
  applicationId: string;
  documents: ViewerDocument[];
  applicantName: string;
  canManage: boolean;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = documents[0];

  async function download(doc: ViewerDocument) {
    setError(null);
    setError(await downloadDocument(doc));
  }

  return (
    <Card title="Resume" data-testid="overview-document" bodyClassName={first ? undefined : "px-5 py-3 max-[759px]:px-4"}>
      {first ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-words text-base" data-testid="overview-document-name">
            {first.fileName} <span className="text-sm text-text-muted">· {formatFileSize(first.sizeBytes)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <ReplaceDocumentButton
                applicationId={applicationId}
                applicantName={applicantName}
                doc={first}
                label={`Replace ${first.fileName}`}
                className={secondaryButton}
              />
            ) : null}
            <button type="button" className={secondaryButton} onClick={() => setViewing(0)}>
              Open
            </button>
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-muted">No resume yet.</p>
          {canManage ? <AddResumeButton applicationId={applicationId} className={secondaryButton} /> : null}
        </div>
      )}
      {first && (first.mediaType === "application/pdf" || isWordPreview(first.mediaType)) ? (
        <InlineResume key={first.id} doc={first} onDownload={() => download(first)} />
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 border-l-4 border-clay pl-2 text-sm font-semibold">
          {error}
        </p>
      ) : null}
      {viewing !== null ? (
        <DocumentViewer
          documents={documents}
          index={viewing}
          applicantName={applicantName}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onDownload={download}
        />
      ) : null}
    </Card>
  );
}
