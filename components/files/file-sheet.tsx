"use client";

import { useEffect, useId, useRef, useState } from "react";
import { button } from "@/components/controls/styles";
import { PdfPages, Zoom, Zoomable } from "@/app/(staff)/receipts/pages-view";

type Opened = { file: File; url: string; kind: "pdf" | "image" | "other" };

/** The file's name from the server's answer, when the link did not say. */
function nameFrom(response: Response): string {
  const header = response.headers.get("content-disposition") ?? "";
  const encoded = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  try {
    if (encoded) return decodeURIComponent(encoded);
  } catch {
    // The plain name below.
  }
  return header.match(/filename="([^"]+)"/i)?.[1] ?? "file";
}

async function open(response: Promise<Response>, given: string): Promise<Opened> {
  // A copy, so the answer can be read again if the page draws this twice.
  const answer = (await response).clone();
  const type = (answer.headers.get("content-type") ?? "").split(";")[0].trim();
  // A refusal or an ended session answers with a page.
  if (!answer.ok || type === "text/html") throw new Error("not a file");
  const blob = await answer.blob();
  const file = new File([blob], given || nameFrom(answer), { type: type || blob.type });
  const kind = file.type === "application/pdf" ? "pdf" : /^image\/(png|jpeg|webp|gif)$/.test(file.type) ? "image" : "other";
  return { file, url: URL.createObjectURL(blob), kind };
}

const canShare = (file: File) => typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

/** A file over the page (story 19.21), for the portal opened from its icon. Close and Esc both leave it. */
export default function FileSheet({ response, name, onClose }: { response: Promise<Response>; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState<string | null>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  useEffect(() => {
    let gone = false;
    let made: string | null = null;
    open(response, name).then(
      (o) => {
        if (gone) return URL.revokeObjectURL(o.url);
        made = o.url;
        setOpened(o);
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [response, name]);

  const save = `${button({ variant: "primary" })} shrink-0`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid="file-sheet"
      // The zoomed picture is a dialog inside this one, and reports its own closing here too.
      onClose={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto h-dvh max-h-dvh w-screen max-w-full overflow-hidden bg-surface p-0 text-text shadow-pop backdrop:bg-backdrop-pages"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-divider px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <h2 id={titleId} className="min-w-0 flex-1 truncate">
            {opened?.file.name ?? (name || "File")}
          </h2>
          {!opened ? null : canShare(opened.file) ? (
            // Pressed again on purpose: a phone shows its sharing sheet only right after a press.
            <button type="button" className={save} onClick={() => void navigator.share({ files: [opened.file] }).catch(() => {})}>
              Save or share
            </button>
          ) : (
            <a href={opened.url} download={opened.file.name} data-saves className={save}>
              Save
            </a>
          )}
          <button type="button" className={`${button({ variant: "secondary" })} shrink-0`} onClick={() => ref.current?.close()}>
            Close
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto overscroll-contain bg-surface-sunken p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" tabIndex={0} role="group" aria-label="File">
          {failed ? (
            <p role="alert" className="p-6 text-center text-base">
              Couldn’t open this file. Close this and try again.
            </p>
          ) : !opened ? (
            <p role="status" className="p-6 text-center text-sm text-text-muted">
              Opening…
            </p>
          ) : opened.kind === "pdf" ? (
            <PdfPages url={opened.url} onZoom={setZoomed} />
          ) : opened.kind === "image" ? (
            <Zoomable src={opened.url} alt={opened.file.name} onZoom={setZoomed} />
          ) : (
            <p className="p-6 text-center text-base">This file can’t be shown here. Save it, or open it in another app.</p>
          )}
        </div>
        <Zoom src={zoomed} onClose={() => setZoomed(null)} />
      </div>
    </dialog>
  );
}
