"use client";

import { useState } from "react";
import { formatFileSize } from "@/src/core/document-types";
import { secondaryButton } from "../../../ui";
import { documentLinkAction } from "./document-actions";
import { DocumentViewer, type ViewerDocument } from "./document-viewer";

/**
 * E07-REQ-22: the first document (the resume, when there is one) with Open,
 * so a reviewer reads it from the first screen. Open uses the same viewer as
 * the Documents card; the rest of the documents are on the Application tab.
 */
export function OverviewDocument({ documents, applicantName }: { documents: ViewerDocument[]; applicantName: string }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = documents[0];

  async function download(doc: ViewerDocument) {
    setError(null);
    const result = await documentLinkAction(doc.id, "attachment").catch(() => null);
    if (!result?.ok) {
      setError(result?.error.message ?? "Couldn't open this document. Try again.");
      return;
    }
    const a = document.createElement("a");
    a.href = result.data.url;
    a.download = doc.fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="overview-document">
      <h4>Resume</h4>
      {first ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-words text-base" data-testid="overview-document-name">
            {first.fileName} <span className="text-sm text-[#6d6a66]">· {formatFileSize(first.sizeBytes)}</span>
          </span>
          <button type="button" className={secondaryButton} onClick={() => setViewing(0)}>
            Open
          </button>
        </div>
      ) : (
        <p className="mt-2 text-sm text-[#6d6a66]">No documents yet.</p>
      )}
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
    </div>
  );
}
