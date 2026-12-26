/** A receipt's picture or PDF inside the viewer: fetched once, drawn, or offered as a download. */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { PdfPages, Zoomable } from "@/components/files/pages-view";
import type { ViewerReceipt } from "./finance/viewer";

type ViewerFile = ViewerReceipt["files"][number];

/** Each file is asked for once while the viewer is open, and kept in this tab's memory only. */
export function useFiles() {
  const held = useRef(new Map<string, Promise<string | null>>());
  const [load] = useState(() => (url: string) => {
    let found = held.current.get(url);
    if (!found) {
      found = fetch(url)
        .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
        .catch(() => null);
      held.current.set(url, found);
      // A failed file is asked for again the next time it is shown.
      void found.then((made) => !made && held.current.delete(url));
    }
    return found;
  });
  useEffect(() => {
    const map = held.current;
    return () => {
      map.forEach((p) => void p.then((made) => made && URL.revokeObjectURL(made)));
      map.clear();
    };
  }, []);
  return load;
}

export const fileUrl = (f: ViewerFile) => `/receipts/finance/files/${f.id}`;
export const shownUrl = (f: ViewerFile) => `${fileUrl(f)}${f.kind === "image" && f.hasReadable ? "?v=readable" : ""}`;
/** A HEIC with no readable copy can only be downloaded. */
export const canShow = (f: ViewerFile) => f.kind === "pdf" || f.hasReadable || f.mediaType !== "image/heic";

function DownloadLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} download className={`${button({ variant: "secondary" })} self-center`}>
      <Download size={16} />
      {children}
    </a>
  );
}

export function CannotShow({ href }: { href: string }) {
  return (
    <div className="flex flex-col items-center gap-2 p-6 text-center">
      <p className="text-sm">This file can’t be shown here.</p>
      <DownloadLink href={href}>Download it</DownloadLink>
    </div>
  );
}

/** One file, drawn when its bytes arrive. */
export function FileView({ url, download, kind, alt, load, onZoom, linked = true }: { linked?: boolean; url: string; download: string; kind: "image" | "pdf"; alt: string; load: (url: string) => Promise<string | null>; onZoom: (src: string) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    void load(url).then((made) => {
      if (gone) return;
      if (made) setSrc(made);
      else setFailed(true);
    });
    return () => {
      gone = true;
    };
  }, [url, load]);

  if (failed) return <CannotShow href={download} />;
  if (!src) return <p className="p-6 text-center text-sm text-text-muted">Opening…</p>;
  if (kind === "pdf") {
    return (
      <PdfPages url={src} onZoom={onZoom}>
        {linked ? <DownloadLink href={download}>Download PDF</DownloadLink> : null}
      </PdfPages>
    );
  }
  // An image the browser can't draw is offered as a download.
  return (
    <div onErrorCapture={() => setFailed(true)}>
      <Zoomable src={src} alt={alt} onZoom={onZoom} />
    </div>
  );
}
