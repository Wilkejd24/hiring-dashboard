"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import Link from "@/components/controls/link";
import { button, select } from "@/components/controls/styles";
import type { HandInScreen } from "@/data/access/receipts-hand-in";
import { ok, type ActionResult } from "@/data/core/result";
import { handInTotals, many, problemWords, type HandInReceipt, type HandInTrip } from "@/data/receipts/hand-in-model";
import { formatMiles } from "@/data/receipts/mileage";
import { formatCents } from "@/data/receipts/money";
import { ErrorBox } from "@/components/forms/form-messages";
import { PdfLink } from "../open-pdf";
import { dayWords } from "@/components/receipts/words";
import { handInAction, takeBackAction } from "./actions";
import { big, exportUrl, HandInList, JustDone, MAX_EXPORT, ReceiptRow, Row, Undone, type HandInPractice } from "../hand-in-parts";
import { tripTitle } from "@/components/receipts/hand-in-words";

/**
 * Handing in to Finance (story 21.4), while someone holds finance access; otherwise ./create-pdf.
 * Everything ready is already ticked, so handing in is one press of the big button. Receipts first, then trips; a
 * receipt with no account can get one in its row, and then it ticks itself.
 */

type Done = { id: string; count: number; totalCents: number };
const tripCents = (t: HandInTrip) => (t.rate === null ? null : Math.round((t.totalMiles * t.rate) / 10000));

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

export function HandIn({ data, practice }: { data: HandInScreen; practice?: HandInPractice }) {
  const router = useRouter();
  const { receipts, trips } = data;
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

  const receiptRow = (r: HandInReceipt) => (
    <ReceiptRow key={r.id} receipt={r} data={data} mayTick={!r.problem} ticked={isTicked(r.id)} onToggle={() => toggle(r.id)} pick={(run) => act(run, () => setUnticked((u) => new Set([...u].filter((x) => x !== r.id))))} />
  );

  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1>Hand in</h1>
        <Link href={practice?.back ?? "/receipts"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          {done ? "Done" : "Cancel"}
        </Link>
      </div>

      {done ? (
        <JustDone
          words={`Handed in ${many(done.count, "item")} · ${formatCents(done.totalCents)}`}
          more="Finance can see them now."
          pending={pending}
          {...(practice ? {} : { undo: () => takeBack(done.id, "Undone. Everything is back to hand in."), pdf: { href: exportUrl({ kind: "pdf", handIn: done.id }), title: many(done.count, "item") } })}
        />
      ) : null}
      {message ? <Undone>{message}</Undone> : null}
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
                    <PdfLink className="flex-1" href={exportUrl({ ...picked, kind: "pdf" })} title={many(totals.count, "item")}>
                      PDF
                    </PdfLink>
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

      <HandInList title="Handed in, waiting for finance" handIns={waiting} pending={pending} onTakeBack={(h) => takeBack(h.id, "Undone. Everything in it is to hand in again.")} />

      {ready.length ? (
        <>
          <div aria-hidden="true" className="h-32 min-[760px]:hidden" />
          <div className="z-10 border-t border-border bg-surface px-4 py-3 max-[759px]:fixed max-[759px]:inset-x-0 max-[759px]:bottom-[var(--tabbar-h)] max-[759px]:pb-6 min-[760px]:sticky min-[760px]:bottom-0 min-[760px]:rounded-(--radius-lg) min-[760px]:border">
            <button type="button" className={big("primary")} data-guide="hand-in" disabled={pending || totals.count === 0} onClick={hand}>
              {totals.count ? `Hand in · ${many(totals.count, "item")} · ${formatCents(totals.totalCents)}` : "Tick something to hand in"}
            </button>
            <p className="mt-1.5 text-center text-[13px] text-text-muted" data-testid="hand-in-split">
              <span className="whitespace-nowrap">Church card {formatCents(totals.cardCents)}</span> · <span className="whitespace-nowrap">Pay me back {formatCents(totals.ownCents)}</span> ·{" "}
              <span className="whitespace-nowrap">Mileage {formatCents(totals.mileageCents)}</span>
            </p>
          </div>
        </>
      ) : null}
    </section>
  );
}
