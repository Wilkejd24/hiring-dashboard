"use client";

import { useEffect, useRef, useState } from "react";
import { button } from "@/components/controls/styles";

/**
 * A receipt's picture or PDF on the screen, tap to zoom. PDF pages are drawn in the browser by pdf.js, loaded only when
 * there is a PDF (`scripts/copy-pdfjs.mjs` puts it under /pdfjs). Used by the check page and by Finance's viewer.
 */

const PDFJS = "/pdfjs/pdf.min.mjs";
const PDF_PAGES_SHOWN = 30;

export function PdfPages({ url, onZoom, children }: { url: string; onZoom: (src: string) => void; children?: React.ReactNode }) {
  const [pages, setPages] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let gone = false;
    const made: string[] = [];
    const draw = async () => {
      // An address made at run time: no bundler (nor the Worker's own build) tries to pull the file into the server code.
      const address = new URL(PDFJS, window.location.origin).href;
      const pdfjs = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ address)) as typeof import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({ url });
      try {
        const doc = await task.promise;
        if (!gone) setTotal(doc.numPages);
        for (let n = 1; n <= Math.min(doc.numPages, PDF_PAGES_SHOWN) && !gone; n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: 1400 / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
          if (!blob || gone) break;
          made.push(URL.createObjectURL(blob));
          setPages([...made]);
        }
      } finally {
        await task.destroy();
      }
    };
    draw().catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [url]);

  return (
    <>
      {pages.map((src, i) => (
        <Zoomable key={src} src={src} alt={`PDF page ${i + 1}`} onZoom={onZoom} />
      ))}
      {!pages.length && !failed ? <p className="p-4 text-center text-sm text-text-muted">Opening the PDF…</p> : null}
      {failed ? <p className="p-4 text-center text-sm text-text-muted">This PDF can’t be shown here.</p> : null}
      {total > PDF_PAGES_SHOWN ? (
        <p className="p-2 text-center text-sm text-text-muted">
          Showing the first {PDF_PAGES_SHOWN} of {total} pages. Open or download the file for the rest.
        </p>
      ) : null}
      {children}
    </>
  );
}

export function Zoomable({ src, alt, onZoom }: { src: string; alt: string; onZoom: (src: string) => void }) {
  return (
    <button type="button" className="block w-full cursor-zoom-in" onClick={() => onZoom(src)} aria-label={`Zoom in: ${alt}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private file, checked on every request */}
      <img src={src} alt={alt} className="mx-auto h-auto max-w-full rounded-(--radius)" />
    </button>
  );
}

export function Zoom({ src, onClose }: { src: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [big, setBig] = useState(true);
  useEffect(() => {
    const dialog = ref.current;
    if (src && dialog && !dialog.open) dialog.showModal();
    if (!src && dialog?.open) dialog.close();
  }, [src]);
  return (
    <dialog ref={ref} aria-label="Receipt, zoomed" onClose={onClose} className="m-auto h-dvh max-h-dvh w-screen max-w-full bg-surface p-0 text-text backdrop:bg-black/60">
      {src ? (
        <div className="flex h-full flex-col">
          <div className="flex justify-end gap-2 border-b border-divider p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <button type="button" className={button({ variant: "secondary" })} onClick={() => setBig(!big)}>
              {big ? "Fit to screen" : "Zoom in"}
            </button>
            <button type="button" className={button({ variant: "primary" })} onClick={onClose}>
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="Receipt, zoomed" className={big ? "w-[220%] max-w-none min-[760px]:w-[140%]" : "mx-auto max-h-full max-w-full object-contain"} />
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
