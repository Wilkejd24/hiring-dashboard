"use client";

import { useState } from "react";
import Link from "@/components/controls/link";
import type { ReceiptViewFile } from "@/data/access/receipts-add";
import { PdfPages, Zoom, Zoomable } from "@/components/files/pages-view";

/** Every page of a receipt, tap to zoom. */

const fileUrl = (id: string, variant?: "readable") => `/receipts/files/${id}${variant ? `?v=${variant}` : ""}`;

/** `srcOf` gives a picture from somewhere else than the server (practice, story 19.10). */
export function Pictures({ files, srcOf }: { files: ReceiptViewFile[]; srcOf?: (id: string) => string }) {
  const [zoomed, setZoomed] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex max-h-[38dvh] flex-col gap-3 overflow-auto rounded-(--radius-lg) bg-surface-sunken p-3 min-[900px]:max-h-[calc(100dvh-11rem)]" data-testid="receipt-pictures" tabIndex={0}>
        {files.map((f, i) => {
          if (f.kind === "pdf") {
            return (
              <PdfPages key={f.id} url={fileUrl(f.id)} onZoom={setZoomed}>
                <Link href={fileUrl(f.id)} target="_blank" className="self-center text-sm font-semibold text-text underline underline-offset-4">
                  Open the PDF
                </Link>
              </PdfPages>
            );
          }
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
          return <Zoomable key={f.id} src={srcOf?.(f.id) ?? fileUrl(f.id, f.hasReadable ? "readable" : undefined)} alt={`Receipt page ${i + 1}`} onZoom={setZoomed} />;
        })}
        {!files.length ? <p className="p-4 text-center text-sm text-text-muted">No picture.</p> : null}
      </div>
      <p className="text-center text-[13px] text-text-muted">Tap to zoom</p>
      <Zoom src={zoomed} onClose={() => setZoomed(null)} />
    </div>
  );
}
