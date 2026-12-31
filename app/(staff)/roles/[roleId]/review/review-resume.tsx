"use client";

import { useEffect, useState } from "react";
import { button } from "@/components/controls/styles";
import { documentLinkAction } from "../applications/[applicationId]/document-actions";
import { DocumentViewer, type ViewerDocument } from "@/components/files/document-viewer";
import { downloadDocument } from "@/components/files/overview-document";
import { WordDocument } from "@/components/files/word-document";
import { isWordPreview } from "@/data/core/document-types";

/**
 * Story 18.2: the first document (the resume, when there is one). From 760px a PDF, an image or a `.docx` shows in the page; on a
 * phone it opens in the viewer. The link is asked for only when it is shown.
 */
export function ReviewResume({ documents, applicantName }: { documents: ViewerDocument[]; applicantName: string }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = documents[0];
  const image = first?.mediaType.startsWith("image/") ?? false;
  const word = first ? isWordPreview(first.mediaType) : false;
  const inline = first && (image || word || first.mediaType === "application/pdf") ? first.id : null;

  useEffect(() => {
    if (!inline) return;
    const wide = window.matchMedia("(min-width: 760px)");
    let current = true;
    let asked = false;
    const load = () => {
      if (!wide.matches || asked) return;
      asked = true;
      documentLinkAction(inline, "inline").then(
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
  }, [inline]);

  if (!first) return <p className="m-0 px-5 py-4 text-text-muted">No resume.</p>;
  return (
    <div className="px-5 py-3.5 max-[759px]:px-4" data-testid="review-resume">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words">{first.fileName}</span>
        <button type="button" className={`${button({ variant: "secondary", size: "sm" })} max-[759px]:w-full`} onClick={() => setViewing(0)}>
          Open{documents.length > 1 ? ` (${documents.length} files)` : ""}
        </button>
      </div>
      {url && image ? <img src={url} alt={first.fileName} className="mt-3 hidden max-w-full min-[760px]:block" /> : null}
      {url && word ? (
        <WordDocument
          key={url}
          url={url}
          fileName={first.fileName}
          onDownload={async () => setError(await downloadDocument(first))}
          className="mt-3 hidden h-[70vh] min-h-[480px] w-full rounded-md border border-divider bg-porcelain min-[760px]:flex"
        />
      ) : null}
      {url && !image && !word ? <iframe src={url} title={first.fileName} className="mt-3 hidden h-[70vh] min-h-[480px] w-full rounded-md border border-divider min-[760px]:block" /> : null}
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
          onDownload={async (doc) => setError(await downloadDocument(doc))}
        />
      ) : null}
    </div>
  );
}
