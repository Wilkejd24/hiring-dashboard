"use client";

/**
 * Story 21.7: a hand-in's receipts, and a PDF, open over the Finance page. Nothing opens a new tab. Files come from the
 * same routes as before, with the same checks and log, fetched when shown (and the next receipt's ahead).
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { SavedMessage } from "@/components/display/saved-message";
import { Zoom } from "@/components/files/pages-view";
import { SendBack } from "./buttons";
import { Shell, useViewer } from "../viewer-shell";
import { canShow, CannotShow, fileUrl, FileView, shownUrl, useFiles } from "../viewer-file";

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
