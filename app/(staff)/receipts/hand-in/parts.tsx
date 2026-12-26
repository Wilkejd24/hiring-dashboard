"use client";

import { useState } from "react";
import { Card } from "@/components/display/card";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import type { HandInScreen, HandInSummary } from "@/data/access/receipts-hand-in";
import type { ActionResult } from "@/data/core/result";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { countWords, handInTotals, problemWords, type HandInReceipt } from "@/data/receipts/hand-in-model";
import { formatCents } from "@/data/receipts/money";
import { AccountPicker } from "../(mine)/check/[id]/account-picker";
import { PdfLink } from "../open-pdf";
import { dayWords } from "@/components/receipts/words";
import { setReceiptAccountAction } from "./actions";
import { accountLine, instantWords, receiptTitle } from "@/components/receipts/hand-in-words";

/** What handing in to Finance (./hand-in), handing in as the old app did (./create-pdf) and Mileage share. */

/** Story 19.10: made-up things to hand in. The press is answered here; there is no file to get. */
export type HandInPractice = { back: string; onDone: () => void };

/** How many ids fit in the address of a download. */
export const MAX_EXPORT = 150;

export const big = (variant: "primary" | "secondary") => `${button({ variant })} min-h-12 w-full text-base`;

export const exportUrl = (params: Record<string, string>) => `/receipts/export?${new URLSearchParams(params).toString()}`;

export function Row({ id, title, sub, amount, ready, ticked, onToggle, note, own, children }: { id: string; title: string; sub: string; amount: string; ready: boolean; ticked: boolean; onToggle: () => void; note: string | null; own?: boolean; children?: React.ReactNode }) {
  return (
    <li className="px-4 py-3" data-testid="hand-in-row">
      <label htmlFor={`tick-${id}`} className={`flex min-h-11 items-center gap-3 ${ready ? "cursor-pointer" : ""}`}>
        <input id={`tick-${id}`} type="checkbox" className="size-6 shrink-0 accent-accent" checked={ticked} disabled={!ready} onChange={onToggle} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-base font-semibold">{title}</span>
            {own ? <span className="shrink-0 rounded-(--radius) bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-soft-text">Pay me back</span> : null}
          </span>
          <span className="block truncate text-[13px] text-text-muted">{sub}</span>
        </span>
        <span className="shrink-0 text-base font-semibold tabular-nums">{amount}</span>
      </label>
      {note ? <p className="ml-9 mt-1 rounded-(--radius) bg-warning-bg px-3 py-2 text-sm text-warning-text">Sent back: {note}</p> : null}
      {children ? <div className="ml-9 mt-2">{children}</div> : null}
    </li>
  );
}

/** A receipt's row. `mayTick` is whether it can be handed in as it is; one with no account gets its picker. */
export function ReceiptRow({ receipt: r, data, mayTick, ticked, onToggle, pick, children }: { receipt: HandInReceipt; data: HandInScreen; mayTick: boolean; ticked: boolean; onToggle: () => void; pick: (run: () => Promise<ActionResult<{ id: string }>>) => void; children?: React.ReactNode }) {
  const year = pickChartYear(data.years, yearOfDate(r.date));
  const accounts = data.accounts.filter((a) => a.year === year);
  return (
    <Row
      id={r.id}
      title={receiptTitle(r)}
      sub={[dayWords(r.date), accountLine(r.accounts), r.problem ? problemWords[r.problem].toLowerCase() : ""].filter(Boolean).join(" · ")}
      amount={r.cents === null ? "No total" : formatCents(r.cents)}
      ready={mayTick}
      ticked={ticked}
      onToggle={onToggle}
      note={r.note}
      own={r.paidBy === "own"}
    >
      {r.problem === "check" ? (
        <Link href={`/receipts/check/${r.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
          Check this receipt
        </Link>
      ) : r.problem === "account" ? (
        <>
          <AccountPicker
            label={`Account for ${receiptTitle(r)}`}
            value=""
            accounts={accounts}
            suggestions={[]}
            onChange={(number) => {
              const account = accounts.find((a) => a.number === number);
              if (account) pick(() => setReceiptAccountAction(r.id, account.id));
            }}
          />
          {children}
        </>
      ) : null}
    </Row>
  );
}

/** A hand-in's PDF: trips alone print as the mileage report, once Finance is not in use. */
const pdfOf = (h: HandInSummary, report: boolean) => (report && !h.content.receipts.length ? `/receipts/mileage/report?kind=pdf&handIn=${h.id}` : exportUrl({ kind: "pdf", handIn: h.id }));

/** Hand-ins made before, newest first, each with its PDF and Undo. Past `most` the rest are behind a press. */
export function HandInList({ title, handIns, most = Infinity, asReport = false, pending, onTakeBack }: { title: string; handIns: HandInSummary[]; most?: number; asReport?: boolean; pending: boolean; onTakeBack: (handIn: HandInSummary) => void }) {
  const [all, setAll] = useState(false);
  if (!handIns.length) return null;
  return (
    <section aria-labelledby="waiting-heading" className="flex flex-col gap-2">
      <h2 id="waiting-heading">{title}</h2>
      <Card className="overflow-hidden" bodyClassName="p-0">
        <ul className="divide-y divide-divider">
          {(all ? handIns : handIns.slice(0, most)).map((h) => {
            const t = handInTotals(h.content.receipts, h.content.trips);
            return (
              <li key={h.id} className="flex flex-col gap-2 px-4 py-3" data-testid="waiting-hand-in">
                <p className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-semibold">
                    {countWords(t)}
                    <span className="block text-[13px] font-normal text-text-muted">Handed in {instantWords(h.handedInAt)}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatCents(t.totalCents)}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <PdfLink href={pdfOf(h, asReport)} title={countWords(t)} />
                  {h.acted ? null : (
                    <button type="button" className={button({ variant: "secondary" })} disabled={pending} onClick={() => onTakeBack(h)}>
                      Undo
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {all || handIns.length <= most ? null : (
          <button type="button" className={`${button({ variant: "ghost" })} min-h-11 w-full`} onClick={() => setAll(true)}>
            Show all {handIns.length}
          </button>
        )}
      </Card>
    </section>
  );
}

/** What was just handed in or sent, with Undo and the PDF. In practice there is neither. */
export function JustDone({ words, more, undo, pdf, pending }: { words: string; more?: string; undo?: () => void; pdf?: { href: string; title: string }; pending: boolean }) {
  return (
    <Card data-testid="handed-in">
      <div role="status" className="flex flex-col gap-3">
        <p className="text-lg font-bold break-words">{words}</p>
        {more ? <p className="text-sm text-text-muted">{more}</p> : null}
        {undo || pdf ? (
          <div className="flex flex-wrap gap-2">
            {undo ? (
              <button type="button" className={button({ variant: "secondary" })} disabled={pending} onClick={undo}>
                Undo
              </button>
            ) : null}
            {pdf ? <PdfLink {...pdf} /> : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function Undone({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-(--radius) bg-success-bg px-3 py-2 text-sm font-semibold text-success-text">
      {children}
    </p>
  );
}
