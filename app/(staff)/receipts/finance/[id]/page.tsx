import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/app/ui/card";
import { Receipt } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { getFinanceHandIn } from "@/src/access/receipts-hand-in";
import { countWords, handInTotals } from "@/src/receipts/hand-in-model";
import { formatMiles, formatRate } from "@/src/receipts/mileage";
import { formatCents } from "@/src/receipts/money";
import { SavedMessage } from "../../../roles/ui";
import { accountLine, instantWords, receiptTitle, tripTitle } from "../../hand-in/words";
import { dayWords } from "../../words";
import { MarkButton, SendBack, UndoButton } from "../buttons";
import { financeActor } from "../load";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hand-in" };

/** Story 21.4: one hand-in for finance: the receipts with their pictures, the trips, the PDF and spreadsheet. */
export default async function FinanceHandInPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await financeActor();
  const { id } = await params;
  const handIn = await getFinanceHandIn(actor, id);
  if (!handIn) notFound();
  const { receipts, trips } = handIn.content;
  const totals = handInTotals(receipts, trips);
  const paysBack = totals.ownCents + totals.mileageCents > 0;
  const open = handIn.state === "open";
  const exportUrl = (kind: string) => `/receipts/finance/export?kind=${kind}&handIn=${handIn.id}`;
  const amounts: [string, number][] = [
    ["Pay me back", totals.ownCents],
    ["Mileage", totals.mileageCents],
    ["Church card", totals.cardCents],
    ["Total", totals.totalCents],
  ];
  return (
    <section className="mx-auto flex w-full max-w-[900px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1>{handIn.ownerName}</h1>
        <Link href={open ? "/receipts/finance" : "/receipts/finance?view=done"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Back
        </Link>
      </div>
      <p className="text-sm text-text-muted">
        {countWords(totals)} · handed in {instantWords(handIn.handedInAt)}
        {handIn.finishedAt ? ` · ${paysBack ? "paid back" : "done"} ${instantWords(handIn.finishedAt)} by ${handIn.finishedBy === handIn.ownerId ? "themselves" : handIn.finishedByName}` : ""}
      </p>
      <Card data-testid="finance-totals">
        <dl className="grid grid-cols-2 gap-3 min-[760px]:grid-cols-4">
          {amounts.map(([label, cents]) => (
            <div key={label}>
              <dt className="text-[13px] font-semibold text-text-muted">{label}</dt>
              <dd className="text-xl font-bold tabular-nums">{formatCents(cents)}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {handIn.mayFinish ? open ? <MarkButton id={handIn.id} who={handIn.ownerName} paysBack={paysBack} /> : <UndoButton id={handIn.id} who={handIn.ownerName} /> : <p className="text-sm font-semibold">This is your own hand-in. Someone else in finance marks it.</p>}
          <a className={button({ variant: "secondary" })} href={exportUrl("pdf")} target="_blank" rel="noopener">
            Open PDF
          </a>
          <a className={button({ variant: "secondary" })} href={exportUrl("xlsx")} download>
            Spreadsheet
          </a>
          <a className={button({ variant: "secondary" })} href={exportUrl("csv")} download>
            CSV
          </a>
        </div>
      </Card>

      {receipts.length ? (
        <section aria-labelledby="receipts-heading" className="flex flex-col gap-2">
          <h2 id="receipts-heading">Receipts</h2>
          <Card className="overflow-hidden" bodyClassName="p-0">
            <ul className="divide-y divide-divider">
              {receipts.map((r) => (
                <li key={r.itemId} className="flex flex-col gap-2 px-4 py-3" data-testid="finance-receipt">
                  <div className="flex items-start gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold">{receiptTitle(r)}</span>
                      <span className="block text-[13px] text-text-muted">{[dayWords(r.date), accountLine(r.accounts), r.paidBy === "own" ? "own money" : "church card", r.purpose].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-base font-semibold tabular-nums">{formatCents(r.cents)}</span>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    {(handIn.files[r.id] ?? []).map((f, i) => {
                      const href = `/receipts/finance/files/${f.id}${f.hasReadable ? "?v=readable" : ""}`;
                      const label = `${receiptTitle(r)}, ${f.kind === "pdf" ? "PDF" : "picture"} ${i + 1}`;
                      return (
                        <a key={f.id} href={href} target="_blank" rel="noopener" aria-label={label} className="grid h-28 w-24 place-items-center overflow-hidden rounded-(--radius) border border-border bg-surface-sunken text-sm font-semibold text-text">
                          {f.hasReadable ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={href} alt="" loading="lazy" className="size-full object-cover object-top" />
                          ) : (
                            <span className="flex flex-col items-center gap-1">
                              <Receipt size={20} />
                              {f.kind === "pdf" ? "PDF" : "File"}
                            </span>
                          )}
                        </a>
                      );
                    })}
                    {(handIn.files[r.id] ?? []).length === 0 ? <span className="text-sm text-text-muted">No picture attached.</span> : null}
                    <span className="ml-auto">{open && handIn.mayFinish ? <SendBack id={handIn.id} itemId={r.itemId} what={receiptTitle(r)} /> : null}</span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      {trips.length ? (
        <section aria-labelledby="trips-heading" className="flex flex-col gap-2">
          <h2 id="trips-heading">Trips</h2>
          <Card className="overflow-hidden" bodyClassName="p-0">
            <ul className="divide-y divide-divider">
              {trips.map((t) => (
                <li key={t.itemId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid="finance-trip">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block text-base font-semibold">{tripTitle(t)}</span>
                    <span className="block text-[13px] text-text-muted">
                      {[dayWords(t.date), tripTitle(t) === t.purpose ? "" : t.purpose, `${formatMiles(t.totalMiles)} mi${t.roundTrip ? " round trip" : ""}`, t.rate === null ? "no rate" : `$${formatRate(t.rate)} a mile`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="text-base font-semibold tabular-nums">{t.rate === null ? "No rate" : formatCents(Math.round((t.totalMiles * t.rate) / 10000))}</span>
                  {open && handIn.mayFinish ? <SendBack id={handIn.id} itemId={t.itemId} what={`the trip on ${dayWords(t.date)}`} /> : null}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
      <SavedMessage />
    </section>
  );
}
