"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card } from "@/app/ui/card";
import Link from "@/app/ui/link";
import { button, select } from "@/app/ui/styles";
import type { HandInScreen, HandInSummary } from "@/src/access/receipts-hand-in";
import { ok, type ActionResult } from "@/src/core/result";
import { pickChartYear, yearOfDate } from "@/src/receipts/chart-year";
import { countWords, handInTotals, many, problemWords, type HandInReceipt, type HandInTrip } from "@/src/receipts/hand-in-model";
import { formatMiles } from "@/src/receipts/mileage";
import { formatCents } from "@/src/receipts/money";
import { ErrorBox } from "../../roles/ui";
import { AccountPicker } from "../(mine)/check/[id]/account-picker";
import { dayWords } from "../words";
import { handInAction, setReceiptAccountAction, takeBackAction } from "./actions";
import { accountLine, instantWords, receiptTitle, tripTitle } from "./words";

/**
 * Everything ready is already ticked, so handing in is one press of the big button. Receipts first, then trips; a
 * receipt with no account can get one in its row, and then it ticks itself.
 */

type Done = { id: string; count: number; totalCents: number };
const MAX_EXPORT = 150;

const big = (variant: "primary" | "secondary") => `${button({ variant })} min-h-12 w-full text-base`;
const tripCents = (t: HandInTrip) => (t.rate === null ? null : Math.round((t.totalMiles * t.rate) / 10000));

function Row({ id, title, sub, amount, ready, ticked, onToggle, note, own, children }: { id: string; title: string; sub: string; amount: string; ready: boolean; ticked: boolean; onToggle: () => void; note: string | null; own?: string; children?: React.ReactNode }) {
  return (
    <li className="px-4 py-3" data-testid="hand-in-row">
      <label htmlFor={`tick-${id}`} className={`flex min-h-11 items-center gap-3 ${ready ? "cursor-pointer" : ""}`}>
        <input id={`tick-${id}`} type="checkbox" className="size-6 shrink-0 accent-accent" checked={ticked} disabled={!ready} onChange={onToggle} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-base font-semibold">{title}</span>
            {own ? <span className="shrink-0 rounded-(--radius) bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-soft-text">{own}</span> : null}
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

/** Names the real reason something isn't ready; only mixed reasons get the general line. */
function notReadyWords(items: (HandInReceipt | HandInTrip)[]): string {
  const problems = items.flatMap((x) => (x.problem ? [x.problem] : []));
  const n = problems.length;
  const it = n === 1 ? "it" : "them";
  if (new Set(problems).size > 1) return `${n} items aren’t ready yet. Each says why below.`;
  if (problems[0] === "account") return `${many(n, "receipt")} ${n === 1 ? "needs" : "need"} an account. Pick one below, or hand ${it} in later.`;
  if (problems[0] === "check") return `${many(n, "receipt")} ${n === 1 ? "needs" : "need"} checking. Check ${it} below, or hand ${it} in later.`;
  return `${many(n, "trip")} ${n === 1 ? "has" : "have"} no mileage rate for ${n === 1 ? "its" : "their"} date. Hand ${it} in once there is one.`;
}

const exportUrl = (params: Record<string, string>) => `/receipts/export?${new URLSearchParams(params).toString()}`;

function Waiting({ handIn, onTakeBack, pending }: { handIn: HandInSummary; onTakeBack: () => void; pending: boolean }) {
  const t = handInTotals(handIn.content.receipts, handIn.content.trips);
  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-testid="waiting-hand-in">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-base font-semibold">
          {countWords(t)}
          <span className="block text-[13px] font-normal text-text-muted">Handed in {instantWords(handIn.handedInAt)}</span>
        </span>
        <span className="font-semibold tabular-nums">{formatCents(t.totalCents)}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <a className={button({ variant: "secondary" })} href={exportUrl({ kind: "pdf", handIn: handIn.id })} target="_blank" rel="noopener">
          Get the PDF
        </a>
        {handIn.acted ? null : (
          <button type="button" className={button({ variant: "secondary" })} disabled={pending} onClick={onTakeBack}>
            Undo
          </button>
        )}
      </div>
    </li>
  );
}

/** Story 19.10: made-up things to hand in. The press is answered here; there is no file to get. */
export type HandInPractice = { back: string; onDone: () => void };

export function HandIn({ data, financeInUse, practice }: { data: HandInScreen; financeInUse: boolean; practice?: HandInPractice }) {
  const router = useRouter();
  const { receipts, trips, years, accounts } = data;
  const ownWords = financeInUse ? "Pay me back" : "My own money";
  const ready = [...receipts.filter((r) => !r.problem), ...trips.filter((t) => !t.problem)].map((x) => x.id);
  // Held as what was unticked, so that something made ready here ticks itself.
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<Done | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [summaryPage, setSummaryPage] = useState(true);
  const [order, setOrder] = useState<"date" | "account">("date");
  const [pending, startTransition] = useTransition();

  // The one just made is shown at the top, with its own Undo.
  const waiting = data.waiting.filter((h) => h.id !== done?.id);
  const isTicked = (id: string) => ready.includes(id) && !unticked.has(id);
  const chosenReceipts = receipts.filter((r) => isTicked(r.id));
  const chosenTrips = trips.filter((t) => isTicked(t.id));
  const totals = handInTotals(chosenReceipts, chosenTrips);
  const allTicked = ready.length > 0 && totals.count === ready.length;
  const notReady = receipts.length + trips.length - ready.length;

  const toggle = (id: string) =>
    setUnticked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function act<T>(run: () => Promise<ActionResult<T>>, after: (data: T) => void) {
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError("Couldn’t save. Check your connection and try again.");
      if (!result.ok) {
        setError(result.error.message);
        router.refresh();
        return;
      }
      after(result.data);
      if (!practice) router.refresh();
    });
  }

  const hand = () =>
    act(
      () => practice ? Promise.resolve(ok({ handInId: "practice", count: totals.count, totalCents: totals.totalCents })) : handInAction({ receiptIds: chosenReceipts.map((r) => r.id), tripIds: chosenTrips.map((t) => t.id), totalCents: totals.totalCents }),
      (r) => {
        setDone({ id: r.handInId, count: r.count, totalCents: r.totalCents });
        setUnticked(new Set());
        window.scrollTo({ top: 0 });
        practice?.onDone();
      },
    );
  const takeBack = (id: string, words: string) =>
    act(
      () => takeBackAction(id),
      () => {
        setDone(null);
        setMessage(words);
      },
    );

  const picked: Record<string, string> = {
    ...(summaryPage ? {} : { summary: "0" }),
    ...(order === "account" ? { sort: "account" } : {}),
    ...(allTicked ? { all: "1" } : { receipts: chosenReceipts.map((r) => r.id).join(","), trips: chosenTrips.map((t) => t.id).join(",") }),
  };
  const canExport = totals.count > 0 && (allTicked || totals.count <= MAX_EXPORT);

  const receiptRow = (r: HandInReceipt) => {
    const year = pickChartYear(years, yearOfDate(r.date));
    return (
      <Row
        key={r.id}
        id={r.id}
        title={receiptTitle(r)}
        sub={[dayWords(r.date), accountLine(r.accounts), r.problem ? problemWords[r.problem].toLowerCase() : ""].filter(Boolean).join(" · ")}
        amount={r.cents === null ? "No total" : formatCents(r.cents)}
        ready={!r.problem}
        ticked={isTicked(r.id)}
        onToggle={() => toggle(r.id)}
        note={r.note}
        own={r.paidBy === "own" ? ownWords : undefined}
      >
        {r.problem === "check" ? (
          <Link href={`/receipts/check/${r.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
            Check this receipt
          </Link>
        ) : r.problem === "account" ? (
          <AccountPicker
            label={`Account for ${receiptTitle(r)}`}
            value=""
            accounts={accounts.filter((a) => a.year === year)}
            suggestions={[]}
            onChange={(number) => {
              const account = accounts.find((a) => a.year === year && a.number === number);
              if (account) act(() => setReceiptAccountAction(r.id, account.id), () => setUnticked((u) => new Set([...u].filter((x) => x !== r.id))));
            }}
          />
        ) : null}
      </Row>
    );
  };

  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1>Hand in</h1>
        <Link href={practice?.back ?? "/receipts"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          {done ? "Done" : "Cancel"}
        </Link>
      </div>

      {done ? (
        <Card data-testid="handed-in">
          <div role="status" className="flex flex-col gap-3">
            <p className="text-lg font-bold">
              Handed in {many(done.count, "item")} · {formatCents(done.totalCents)}
            </p>
            {financeInUse ? <p className="text-sm text-text-muted">Finance can see them now.</p> : null}
            <div className="flex flex-wrap gap-2" hidden={!!practice}>
              <button type="button" className={button({ variant: "secondary" })} disabled={pending} onClick={() => takeBack(done.id, "Undone. Everything is back to hand in.")}>
                Undo
              </button>
              <a className={button({ variant: "secondary" })} href={exportUrl({ kind: "pdf", handIn: done.id })} target="_blank" rel="noopener">
                Get the PDF
              </a>
            </div>
          </div>
        </Card>
      ) : null}
      {message ? (
        <p role="status" className="rounded-(--radius) bg-success-bg px-3 py-2 text-sm font-semibold text-success-text">
          {message}
        </p>
      ) : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}

      {receipts.length + trips.length === 0 ? (
        done ? null : (
          <Card>
            <div className="py-4 text-center">
              <p className="text-base font-semibold">Nothing to hand in</p>
              <p className="mt-1 text-sm text-text-muted">Everything you’ve added has been handed in.</p>
              <Link href="/receipts" className={`${button({ variant: "secondary" })} mt-3`}>
                Back to My receipts
              </Link>
            </div>
          </Card>
        )
      ) : (
        <>
          {notReady ? (
            <p className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">
              {notReadyWords([...receipts, ...trips])}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <h2>Choose what to hand in</h2>
            <button type="button" className={`${button({ variant: "ghost" })} min-h-11`} onClick={() => setUnticked(allTicked ? new Set(ready) : new Set())}>
              {allTicked ? "Untick all" : "Select all"}
            </button>
          </div>
          {receipts.length ? (
            <Card className="overflow-hidden" bodyClassName="p-0">
              <ul aria-label="Receipts" className="divide-y divide-divider">
                {receipts.map(receiptRow)}
              </ul>
            </Card>
          ) : null}
          {trips.length ? (
            <Card className="overflow-hidden" bodyClassName="p-0">
              <ul aria-label="Trips" className="divide-y divide-divider">
                {trips.map((t) => (
                  <Row
                    key={t.id}
                    id={t.id}
                    title={tripTitle(t)}
                    sub={[dayWords(t.date), `${formatMiles(t.totalMiles)} mi`, t.roundTrip ? "round trip" : "", t.problem ? problemWords[t.problem].toLowerCase() : ""].filter(Boolean).join(" · ")}
                    amount={t.rate === null ? "No rate" : formatCents(tripCents(t))}
                    ready={!t.problem}
                    ticked={isTicked(t.id)}
                    onToggle={() => toggle(t.id)}
                    note={t.note}
                  />
                ))}
              </ul>
            </Card>
          ) : null}
          <Card>
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-accent">More options</summary>
              <div className="mt-3 flex flex-col gap-3">
                <p className="text-sm text-text-muted">A PDF or spreadsheet of what’s ticked, for your records. It doesn’t hand anything in.</p>
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" className="size-5 accent-accent" checked={summaryPage} onChange={(e) => setSummaryPage(e.target.checked)} />
                  Include a summary page
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  Order
                  <select className={select} value={order} onChange={(e) => setOrder(e.target.value as "date" | "account")}>
                    <option value="date">By date</option>
                    <option value="account">Grouped by account</option>
                  </select>
                </label>
                {practice ? (
                  <p className="text-sm text-text-muted">There is no file to get in practice.</p>
                ) : canExport ? (
                  <div className="flex gap-2">
                    <a className={`${button({ variant: "secondary" })} flex-1`} href={exportUrl({ ...picked, kind: "pdf" })} target="_blank" rel="noopener">
                      PDF
                    </a>
                    <a className={`${button({ variant: "secondary" })} flex-1`} href={exportUrl({ ...picked, kind: "csv" })} download>
                      CSV
                    </a>
                    <a className={`${button({ variant: "secondary" })} flex-1`} href={exportUrl({ ...picked, kind: "xlsx" })} download>
                      XLSX
                    </a>
                  </div>
                ) : (
                  <p className="text-sm text-text-muted">{totals.count ? `Tick up to ${MAX_EXPORT} at a time, or tick all.` : "Tick something first."}</p>
                )}
              </div>
            </details>
          </Card>
        </>
      )}

      {waiting.length ? (
        <section aria-labelledby="waiting-heading" className="flex flex-col gap-2">
          <h2 id="waiting-heading">{financeInUse ? "Handed in, waiting for finance" : "Handed in"}</h2>
          <Card className="overflow-hidden" bodyClassName="p-0">
            <ul className="divide-y divide-divider">
              {waiting.map((h) => (
                <Waiting key={h.id} handIn={h} pending={pending} onTakeBack={() => takeBack(h.id, "Undone. Everything in it is to hand in again.")} />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      {ready.length ? (
        <>
          <div aria-hidden="true" className="h-32 min-[760px]:hidden" />
          <div className="z-10 border-t border-border bg-surface px-4 py-3 max-[759px]:fixed max-[759px]:inset-x-0 max-[759px]:bottom-[var(--tabbar-h)] max-[759px]:pb-6 min-[760px]:sticky min-[760px]:bottom-0 min-[760px]:rounded-(--radius-lg) min-[760px]:border">
            <button type="button" className={big("primary")} data-guide="hand-in" disabled={pending || totals.count === 0} onClick={hand}>
              {totals.count ? `Hand in · ${many(totals.count, "item")} · ${formatCents(totals.totalCents)}` : "Tick something to hand in"}
            </button>
            <p className="mt-1.5 text-center text-[13px] text-text-muted" data-testid="hand-in-split">
              <span className="whitespace-nowrap">Church card {formatCents(totals.cardCents)}</span> · <span className="whitespace-nowrap">{ownWords} {formatCents(totals.ownCents)}</span> ·{" "}
              <span className="whitespace-nowrap">Mileage {formatCents(totals.mileageCents)}</span>
            </p>
          </div>
        </>
      ) : null}
    </section>
  );
}
