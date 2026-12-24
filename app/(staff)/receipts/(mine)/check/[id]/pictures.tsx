"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import type { ReceiptViewFile } from "@/src/access/receipts-add";

/**
 * Every page of a receipt, tap to zoom. PDF pages are drawn in the browser by pdf.js, loaded only here and only when
 * there is a PDF (`scripts/copy-pdfjs.mjs` puts it under /pdfjs).
 */

const fileUrl = (id: string, variant?: "readable") => `/receipts/files/${id}${variant ? `?v=${variant}` : ""}`;

const PDFJS = "/pdfjs/pdf.min.mjs";
const PDF_PAGES_SHOWN = 30;

function PdfPages({ fileId, onZoom }: { fileId: string; onZoom: (src: string) => void }) {
  const [pages, setPages] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    const made: string[] = [];
    const draw = async () => {
      // An address made at run time: no bundler (nor the Worker's own build) tries to pull the file into the server code.
      const address = new URL(PDFJS, window.location.origin).href;
      const pdfjs = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ address)) as typeof import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({ url: fileUrl(fileId) });
      try {
        const doc = await task.promise;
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
  }, [fileId]);

  return (
    <>
      {pages.map((src, i) => (
        <Zoomable key={src} src={src} alt={`PDF page ${i + 1}`} onZoom={onZoom} />
      ))}
      {!pages.length && !failed ? <p className="p-4 text-center text-sm text-text-muted">Opening the PDF…</p> : null}
      {failed ? <p className="p-4 text-center text-sm text-text-muted">This PDF can’t be shown here.</p> : null}
      <Link href={fileUrl(fileId)} target="_blank" className="self-center text-sm font-semibold text-text underline underline-offset-4">
        Open the PDF
      </Link>
    </>
  );
}

function Zoomable({ src, alt, onZoom }: { src: string; alt: string; onZoom: (src: string) => void }) {
  return (
    <button type="button" className="block w-full cursor-zoom-in" onClick={() => onZoom(src)} aria-label={`Zoom in: ${alt}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private file, checked on every request */}
      <img src={src} alt={alt} className="mx-auto h-auto max-w-full rounded-(--radius)" />
    </button>
  );
}

function Zoom({ src, onClose }: { src: string | null; onClose: () => void }) {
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
          <div className="flex justify-end gap-2 border-b border-divider p-2">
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

export function Pictures({ files }: { files: ReceiptViewFile[] }) {
  const [zoomed, setZoomed] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex max-h-[38dvh] flex-col gap-3 overflow-auto rounded-(--radius-lg) bg-surface-sunken p-3 min-[900px]:max-h-[calc(100dvh-11rem)]" data-testid="receipt-pictures" tabIndex={0}>
        {files.map((f, i) => {
          if (f.kind === "pdf") return <PdfPages key={f.id} fileId={f.id} onZoom={setZoomed} />;
          if (!f.hasReadable && f.mediaType === "image/heic") {
            return (
              <p key={f.id} className="p-4 text-center text-sm">
                This browser can’t open HEIC. The file is kept.{" "}
                <Link href={fileUrl(f.id)} className="font-semibold text-text underline">
                  Download it
                </Link>
              </p>
            );
          }
          return <Zoomable key={f.id} src={fileUrl(f.id, f.hasReadable ? "readable" : undefined)} alt={`Receipt page ${i + 1}`} onZoom={setZoomed} />;
        })}
        {!files.length ? <p className="p-4 text-center text-sm text-text-muted">No picture.</p> : null}
      </div>
      <p className="text-center text-[13px] text-text-muted">Tap to zoom</p>
      <Zoom src={zoomed} onClose={() => setZoomed(null)} />
    </div>
  );
}
