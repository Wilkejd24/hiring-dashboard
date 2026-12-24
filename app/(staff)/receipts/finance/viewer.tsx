"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download } from "@/app/ui/icons";
import { button } from "@/app/ui/styles";
import { SavedMessage } from "../../roles/ui";
import { PdfPages, Zoom, Zoomable } from "../pages-view";
import { SendBack } from "./buttons";

/**
 * Story 21.7: a hand-in's receipts, and a PDF, open over the Finance page. Nothing opens a new tab. Files come from the
 * same routes as before, with the same checks and log, fetched when shown (and the next receipt's ahead).
 */

export type ViewerReceipt = {
  itemId: string;
  title: string;
  vendor: string;
  date: string;
  amount: string;
  accounts: { name: string; amount: string }[];
  paidWith: string;
  purpose: string;
  files: { id: string; kind: "image" | "pdf"; hasReadable: boolean; mediaType: string }[];
};

type ViewerFile = ViewerReceipt["files"][number];

// --- Opening and closing --------------------------------------------------------

/**
 * Opening adds a step to the browser's history, so the phone's back gesture closes the viewer and stays on the page.
 * Every way of closing goes back over that step. Focus returns to what was pressed.
 */
function useViewer() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const closing = useRef(false);
  const changed = useRef(false);
  const goTo = useRef("");

  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      setOpen(false);
      // The page under the viewer is gone: now that we are back on its own history step, put the next page there.
      if (goTo.current) router.replace(goTo.current);
      // Going back shows the page as it was before opening: ask again if something was changed since.
      if (changed.current || goTo.current) router.refresh();
      changed.current = false;
      goTo.current = "";
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open, router]);

  useEffect(() => {
    if (open || !opener.current) return;
    const back = opener.current.isConnected ? opener.current : document.getElementById("receipts-heading");
    back?.focus({ preventScroll: true });
    opener.current = null;
  }, [open]);

  return {
    open,
    show(from: HTMLElement) {
      opener.current = from;
      closing.current = false;
      window.history.pushState({ receiptViewer: true }, "");
      setOpen(true);
    },
    close() {
      if (closing.current) return;
      closing.current = true;
      window.history.back();
    },
    markChanged() {
      changed.current = true;
    },
    /** Closes and replaces the page, so that Back never returns to it. */
    leaveFor(to: string) {
      goTo.current = to;
      this.close();
    },
  };
}

function Shell({ title, onClose, actions, footer, onKeyDown, children }: { title: string; onClose: () => void; actions?: ReactNode; footer?: ReactNode; onKeyDown?: (e: KeyboardEvent<HTMLDialogElement>) => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid="receipt-viewer"
      // A dialog inside this one (zoom, send back) reports its own closing here too: only ours counts.
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={onKeyDown}
      className="m-auto h-dvh max-h-dvh w-screen max-w-full overflow-hidden bg-surface p-0 text-text shadow-pop backdrop:bg-backdrop-pages min-[760px]:h-[calc(100dvh-3rem)] min-[760px]:w-[min(1120px,calc(100%-3rem))] min-[760px]:rounded-(--radius-lg)"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-divider px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <h2 id={titleId} aria-live="polite" className="min-w-0 flex-1 truncate">
            {title}
          </h2>
          {actions}
          <button type="button" className={button({ variant: "secondary" })} onClick={onClose}>
            Close
          </button>
        </header>
        {children}
        {footer ? <footer className="border-t border-divider px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">{footer}</footer> : null}
      </div>
    </dialog>
  );
}

// --- Files ------------------------------------------------------------------------

/** Each file is asked for once while the viewer is open, and kept in this tab's memory only. */
function useFiles() {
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

const fileUrl = (f: ViewerFile) => `/receipts/finance/files/${f.id}`;
const shownUrl = (f: ViewerFile) => `${fileUrl(f)}${f.kind === "image" && f.hasReadable ? "?v=readable" : ""}`;
/** A HEIC with no readable copy can only be downloaded. */
const canShow = (f: ViewerFile) => f.kind === "pdf" || f.hasReadable || f.mediaType !== "image/heic";

function DownloadLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} download className={`${button({ variant: "secondary" })} self-center`}>
      <Download size={16} />
      {children}
    </a>
  );
}

function CannotShow({ href }: { href: string }) {
  return (
    <div className="flex flex-col items-center gap-2 p-6 text-center">
      <p className="text-sm">This file can’t be shown here.</p>
      <DownloadLink href={href}>Download it</DownloadLink>
    </div>
  );
}

/** One file, drawn when its bytes arrive. */
function FileView({ url, download, kind, alt, load, onZoom, linked = true }: { linked?: boolean; url: string; download: string; kind: "image" | "pdf"; alt: string; load: (url: string) => Promise<string | null>; onZoom: (src: string) => void }) {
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

// --- A hand-in's receipts -------------------------------------------------------

const Opening = createContext<(itemId: string, from: HTMLElement) => void>(() => {});

export function OpenReceipt({ itemId, label, className, children }: { itemId: string; label?: string; className?: string; children: ReactNode }) {
  const show = useContext(Opening);
  return (
    <button type="button" aria-haspopup="dialog" aria-label={label} className={className} onClick={(e) => show(itemId, e.currentTarget)}>
      {children}
    </button>
  );
}

export function ReceiptViewer({ handInId, receipts, maySendBack, children }: { handInId: string; receipts: ViewerReceipt[]; maySendBack: boolean; children: ReactNode }) {
  const viewer = useViewer();
  const [at, setAt] = useState({ id: "", index: 0 });
  /** Sent back from here, and so no longer in the hand-in even before the page is read again. */
  const [sent, setSent] = useState<string[]>([]);
  const items = receipts.filter((r) => !sent.includes(r.itemId));

  return (
    <Opening.Provider
      value={(itemId, from) => {
        setAt({ id: itemId, index: items.findIndex((r) => r.itemId === itemId) });
        viewer.show(from);
      }}
    >
      {children}
      {viewer.open ? (
        <Receipts
          handInId={handInId}
          items={items}
          at={at}
          maySendBack={maySendBack}
          onMove={(index) => setAt({ id: items[index]!.itemId, index })}
          onSent={(itemId) => {
            viewer.markChanged();
            // The one after takes its place; after the last there is nothing to go on to.
            const index = items.findIndex((r) => r.itemId === itemId);
            const next = items[index + 1];
            setSent((s) => [...s, itemId]);
            if (next) setAt({ id: next.itemId, index });
            else viewer.close();
          }}
          onEmptied={(to) => viewer.leaveFor(to)}
          onClose={viewer.close}
        />
      ) : null}
    </Opening.Provider>
  );
}

function Receipts({ handInId, items, at, maySendBack, onMove, onSent, onEmptied, onClose }: { handInId: string; items: ViewerReceipt[]; at: { id: string; index: number }; maySendBack: boolean; onMove: (index: number) => void; onSent: (itemId: string) => void; onEmptied: (to: string) => void; onClose: () => void }) {
  const load = useFiles();
  const [zoomed, setZoomed] = useState<string | null>(null);
  const found = items.findIndex((r) => r.itemId === at.id);
  const index = found >= 0 ? found : Math.min(at.index, items.length - 1);
  const item = items[index];
  const next = items[index + 1];

  // Only the next receipt's files are fetched ahead.
  useEffect(() => {
    next?.files.filter(canShow).forEach((f) => void load(shownUrl(f)));
  }, [next, load]);

  if (!item) return null;
  const place = `${index + 1} of ${items.length}`;
  const move = (to: number) => {
    if (to >= 0 && to < items.length) onMove(to);
  };
  const facts: [string, ReactNode][] = [
    ["Vendor", item.vendor || "Not entered"],
    ["Date", item.date],
    ["Amount", <span key="a" className="text-xl font-bold tabular-nums">{item.amount}</span>],
    [
      item.accounts.length > 1 ? "Split" : "Account",
      item.accounts.length === 0 ? (
        "None picked"
      ) : item.accounts.length === 1 ? (
        item.accounts[0]!.name
      ) : (
        <ul key="s">
          {item.accounts.map((a) => (
            <li key={a.name} className="flex justify-between gap-3">
              <span>{a.name}</span>
              <span className="tabular-nums">{a.amount}</span>
            </li>
          ))}
        </ul>
      ),
    ],
    ["Paid with", item.paidWith],
    ["Purpose", item.purpose || "Not entered"],
  ];
  return (
    <Shell
      title={`${item.title} · ${place}`}
      onClose={onClose}
      onKeyDown={(e) => {
        // Not while zoomed or writing a note.
        if ((e.target as HTMLElement).closest("dialog") !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.key === "ArrowLeft") move(index - 1);
        else if (e.key === "ArrowRight") move(index + 1);
        else return;
        e.preventDefault();
      }}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          {/* aria-disabled, so focus stays put at either end. */}
          <button type="button" aria-label="Previous receipt" aria-disabled={index === 0} className={`${button({ variant: "secondary" })} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`} onClick={() => move(index - 1)}>
            <ChevronLeft size={16} />
            Previous
          </button>
          <span className="px-1 text-sm font-semibold tabular-nums">{place}</span>
          <button type="button" aria-label="Next receipt" aria-disabled={!next} className={`${button({ variant: "primary" })} aria-disabled:cursor-not-allowed aria-disabled:opacity-50`} onClick={() => move(index + 1)}>
            Next
            <ChevronRight size={16} />
          </button>
          {maySendBack ? (
            <span className="ml-auto">
              <SendBack key={item.itemId} id={handInId} itemId={item.itemId} what={item.title} onSent={() => onSent(item.itemId)} onEmptied={onEmptied} />
            </span>
          ) : null}
        </div>
      }
    >
      <div key={item.itemId} className="min-h-0 flex-1 overflow-auto overscroll-contain min-[760px]:grid min-[760px]:grid-cols-[minmax(0,1fr)_320px] min-[760px]:overflow-hidden">
        <div className="flex flex-col gap-3 bg-surface-sunken p-3 min-[760px]:overflow-auto min-[760px]:overscroll-contain" data-testid="viewer-files" tabIndex={0} aria-label="Pictures" role="group">
          {item.files.map((f, i) =>
            canShow(f) ? (
              <FileView key={f.id} url={shownUrl(f)} download={fileUrl(f)} kind={f.kind} alt={`${item.title}, ${f.kind === "pdf" ? "PDF" : "picture"} ${i + 1}`} load={load} onZoom={setZoomed} />
            ) : (
              <CannotShow key={f.id} href={fileUrl(f)} />
            ),
          )}
          {item.files.length === 0 ? <p className="p-6 text-center text-sm text-text-muted">No picture attached.</p> : null}
        </div>
        <dl className="flex flex-col gap-3 p-4 min-[760px]:overflow-auto min-[760px]:border-l min-[760px]:border-divider" data-testid="viewer-details">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[13px] font-semibold text-text-muted">{label}</dt>
              <dd className="text-base break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Zoom src={zoomed} onClose={() => setZoomed(null)} />
      <SavedMessage />
    </Shell>
  );
}

// --- A PDF ------------------------------------------------------------------------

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
