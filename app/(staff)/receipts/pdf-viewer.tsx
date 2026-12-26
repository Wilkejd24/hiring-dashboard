"use client";

/** A PDF over the page it was opened from. */

import { useState } from "react";
import { Download } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { Zoom } from "@/components/files/pages-view";
import { Shell, useViewer } from "./viewer-shell";
import { FileView, useFiles } from "./viewer-file";

/** "Open PDF": the hand-in's PDF over the page, with Download beside it. */
export function OpenPdf({ href, title, label }: { href: string; title: string; label?: string }) {
  const viewer = useViewer();
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={label} className={button({ variant: "secondary" })} onClick={(e) => viewer.show(e.currentTarget)}>
        Open PDF
      </button>
      {viewer.open ? <PdfView href={href} title={title} onClose={viewer.close} /> : null}
    </>
  );
}

/** Any PDF over the page it was opened from, with Close, Download and the back gesture (story 21.11). */
export function usePdfViewer() {
  const viewer = useViewer();
  const [pdf, setPdf] = useState({ href: "", title: "" });
  return {
    show(href: string, title: string, from: HTMLElement) {
      setPdf({ href, title });
      viewer.show(from);
      // What was just handed in shows once it is closed.
      viewer.markChanged();
    },
    view: viewer.open ? <PdfView {...pdf} onClose={viewer.close} /> : null,
  };
}

function PdfView({ href, title, onClose }: { href: string; title: string; onClose: () => void }) {
  const load = useFiles();
  const [zoomed, setZoomed] = useState<string | null>(null);
  return (
    <Shell
      title={title}
      onClose={onClose}
      actions={
        <a href={href} download className={button({ variant: "primary" })}>
          <Download size={16} />
          Download
        </a>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto overscroll-contain bg-surface-sunken p-3" data-testid="viewer-files" tabIndex={0} aria-label="Pages" role="group">
        <div className="mx-auto flex w-full max-w-[800px] flex-col gap-3">
          <FileView linked={false} url={href} download={href} kind="pdf" alt={title} load={load} onZoom={setZoomed} />
        </div>
      </div>
      <Zoom src={zoomed} onClose={() => setZoomed(null)} />
    </Shell>
  );
}
