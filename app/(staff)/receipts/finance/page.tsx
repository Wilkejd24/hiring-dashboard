import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/display/card";
import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { button, select } from "@/components/controls/styles";
import { listLeftPeople } from "@/data/access/leaving";
import { getFinance, type HandInSummary } from "@/data/access/receipts-hand-in";
import { countWords, handInTotals } from "@/data/receipts/hand-in-model";
import { formatCents } from "@/data/receipts/money";
import { SavedMessage } from "@/components/display/saved-message";
import { instantWords } from "@/components/receipts/hand-in-names";
import { CarriedMessage, MarkButton, UndoButton } from "./buttons";
import { financeActor } from "./load";
import { OpenPdf } from "../pdf-viewer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Finance" };

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

function Row({ handIn, children }: { handIn: HandInSummary; children: React.ReactNode }) {
  const t = handInTotals(handIn.content.receipts, handIn.content.trips);
  const back = t.ownCents + t.mileageCents;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid="finance-row">
      <Link href={`/receipts/finance/${handIn.id}`} className="min-w-0 flex-1 basis-48 py-1 text-text no-underline">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-base font-semibold">
          <span className="max-w-full truncate">{handIn.ownerName}</span>
          {handIn.ownerActive ? null : <Chip>No longer on staff</Chip>}
        </span>
        <span className="block text-[13px] text-text-muted">
          {countWords(t)} · handed in {instantWords(handIn.handedInAt)}
          {handIn.handedInByName ? ` by ${handIn.handedInByName} for them` : ""}
          {handIn.state === "finished" && handIn.finishedAt ? ` · ${back ? "paid back" : "done"} ${instantWords(handIn.finishedAt)}` : ""}
          {handIn.finishedByName ? (handIn.finishedBy === handIn.ownerId ? " by themselves" : ` by ${handIn.finishedByName}`) : ""}
        </span>
      </Link>
      <Chip variant={back ? "accent" : "neutral"}>{back ? `Pay back ${formatCents(back)}` : "Church card only"}</Chip>
      <span className="text-base font-semibold tabular-nums">{formatCents(t.totalCents)}</span>
      <div className="flex flex-wrap items-center gap-2">
        <OpenPdf href={`/receipts/finance/export?kind=pdf&handIn=${handIn.id}`} title={`PDF: ${handIn.ownerName}`} label={`Open PDF: ${handIn.ownerName}`} />
        {children}
      </div>
    </li>
  );
}

/** Story 21.4: what staff have handed in. Waiting first, oldest at the top; then what is finished, to search. */
export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await financeActor();
  const query = await searchParams;
  const done = query.view === "done";
  const person = one(query.person);
  const year = one(query.year);
  const data = await getFinance(actor, { person, year });
  if (!data) notFound();
  const left = done ? [] : await listLeftPeople(actor);
  const list = done ? data.finished : data.waiting;
  // The spreadsheet holds what the list shows.
  const filter = done ? new URLSearchParams(Object.entries({ person, year }).filter((e): e is [string, string] => !!e[1])).toString() : "";
  const sheet = (kind: string) => `/receipts/finance/export?kind=${kind}&state=${done ? "finished" : "open"}${filter ? `&${filter}` : ""}`;
  return (
    <section className="mx-auto flex w-full max-w-[900px] flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1>Finance</h1>
          <p className="text-sm text-text-muted">Everything staff have handed in</p>
        </div>
        <div className="flex gap-2">
          <a className={button({ variant: "secondary" })} href={sheet("xlsx")} download>
            Spreadsheet
          </a>
          <a className={button({ variant: "secondary" })} href={sheet("csv")} download>
            CSV
          </a>
        </div>
      </div>
      <div>
        <SegmentedControl
          label="Hand-ins"
          selected={done ? "done" : "waiting"}
          segments={[
            { key: "waiting", href: "/receipts/finance", label: data.waiting.length ? `To pay back or file · ${data.waiting.length}` : "To pay back or file" },
            { key: "done", href: "/receipts/finance?view=done", label: "Done" },
          ]}
        />
      </div>
      {left.length ? (
        <Card title="Not handed in, from people who have left" data-testid="finance-left" bodyClassName="p-0">
          <ul className="divide-y divide-divider">
            {left.map((p) => (
              <li key={p.id}>
                <Link href={`/receipts/finance/left/${p.id}`} className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-text no-underline max-[759px]:px-4">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block text-base font-semibold [overflow-wrap:anywhere]">{p.name}</span>
                    <span className="block text-[13px] text-text-muted">{countWords(p)}</span>
                  </span>
                  <span className="text-base font-semibold tabular-nums">{formatCents(p.totalCents)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {done ? (
        <form className="flex flex-wrap items-end gap-2" action="/receipts/finance">
          <input type="hidden" name="view" value="done" />
          <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
            Person
            <select name="person" className={select} defaultValue={person ?? ""}>
              <option value="">Everyone</option>
              {data.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Year
            <select name="year" className={select} defaultValue={year ?? ""}>
              <option value="">All years</option>
              {data.years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={button({ variant: "secondary" })}>
            Show
          </button>
        </form>
      ) : null}
      {list.length ? (
        <Card className="overflow-hidden" bodyClassName="p-0">
          <ul className="divide-y divide-divider">
            {list.map((h) => {
              const t = handInTotals(h.content.receipts, h.content.trips);
              const mine = h.ownerId === actor.userId && !data.alone;
              const made = h.handedInBy === data.readerId && !data.alone;
              return (
                <Row key={h.id} handIn={h}>
                  {mine || made ? (
                    <span className="text-[13px] text-text-muted">{mine ? "Yours" : "You handed it in"}: someone else marks it</span>
                  ) : done ? (
                    <UndoButton id={h.id} who={h.ownerName} />
                  ) : (
                    <MarkButton id={h.id} who={h.ownerName} paysBack={t.ownCents + t.mileageCents > 0} />
                  )}
                </Row>
              );
            })}
          </ul>
        </Card>
      ) : (
        <Card>
          <p className="py-4 text-center text-base font-semibold">{done ? (person || year ? "Nothing matches" : "Nothing done yet") : "Nothing waiting"}</p>
        </Card>
      )}
      {!done && list.length ? <p className="text-sm text-text-muted">Something wrong? Open it and send one receipt or trip back with a short note.</p> : null}
      <SavedMessage />
      <CarriedMessage />
    </section>
  );
}
