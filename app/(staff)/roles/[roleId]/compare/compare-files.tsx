"use client";

import { useState } from "react";
import { DocumentViewer, type ViewerDocument } from "../applications/[applicationId]/document-viewer";
import { downloadDocument } from "../applications/[applicationId]/overview-document";
import { textButton } from "@/components/controls/styles";

/** One candidate's files, each opening in the same viewer as the profile. */
export function CompareFiles({ documents, applicantName }: { documents: ViewerDocument[]; applicantName: string }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      {documents.map((d, i) => (
        <button key={d.id} type="button" className={`${textButton} max-w-full text-left break-all`} onClick={() => setViewing(i)} data-testid="compare-file">
          Open {d.fileName}
        </button>
      ))}
      {error ? (
        <p role="alert" className="m-0 text-sm font-semibold">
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
          onDownload={async (doc) => setError(await downloadDocument(doc))}
        />
      ) : null}
    </div>
  );
}
