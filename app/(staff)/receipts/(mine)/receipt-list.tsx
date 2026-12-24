"use client";

import { useState } from "react";
import { Chip } from "@/app/ui/chip";
import { Card } from "@/app/ui/card";
import { EmptyState } from "@/app/ui/empty-state";
import { Receipt } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { input, select } from "@/app/ui/styles";
import type { ReceiptListRow } from "@/src/access/receipts-add";
import { formatCents } from "@/src/receipts/money";
import { dayWords } from "../words";

/** My receipts: what needs checking, then to hand in, handed in and paid back, with search and a year (story 21.2). */

type Tab = "to_hand_in" | "handed_in" | "paid_back";

const stateWords = (r: ReceiptListRow) =>
  r.draft ? "Needs checking" : r.state === "to_hand_in" ? "To hand in" : r.state === "handed_in" ? "Handed in" : r.state === "paid_back" ? "Paid back" : "Done";

const accountWords = (r: ReceiptListRow) =>
  r.accounts.length === 0 ? null : r.accounts.length === 1 ? `${r.accounts[0]!.number} ${r.accounts[0]!.name}` : `Split: ${r.accounts.map((a) => a.number).join(", ")}`;

function Row({ row }: { row: ReceiptListRow }) {
  const account = accountWords(row);
  return (
    <li data-testid="receipt-row">
      <Link href={`/receipts/check/${row.id}`} className="flex items-center gap-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline">
        <Receipt size={20} className="shrink-0 text-text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{row.vendor || (row.reading === "pending" ? "Being read" : "New receipt")}</span>
          <span className="block text-[13px] text-text-muted">
            {dayWords(row.date)}
            {account ? ` · ${account}` : ""}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Chip variant={row.draft ? "warning" : row.state === "to_hand_in" ? "neutral" : "success"}>{stateWords(row)}</Chip>
            {!row.draft && !account ? <Chip variant="warning">Choose account</Chip> : null}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCents(row.totalCents)}</span>
      </Link>
    </li>
  );
}

const sum = (rows: ReceiptListRow[]) => rows.reduce((total, r) => total + (r.totalCents ?? 0), 0);
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What can be handed in: checked, not yet handed in, and filed under an account. Story 21.4 adds the button. */
function Ready({ rows, waiting }: { rows: ReceiptListRow[]; waiting: number }) {
  const own = rows.filter((r) => r.paidBy === "own");
  const church = rows.filter((r) => r.paidBy === "church_card");
  return (
    <Card title="Ready to hand in">
      <p className="text-2xl font-semibold tabular-nums" data-testid="ready-total">
        {formatCents(sum(rows))}
      </p>
      <p className="text-[13px] font-semibold text-text-muted">{many(rows.length, "receipt")}</p>
      <dl className="mt-3 flex flex-col gap-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt>Pay me back</dt>
          <dd className="font-semibold tabular-nums">{formatCents(sum(own))}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Church card</dt>
          <dd className="font-semibold tabular-nums">{formatCents(sum(church))}</dd>
        </div>
      </dl>
      {waiting ? (
        <p className="mt-3 rounded-(--radius) bg-warning-bg px-3 py-2 text-[13px] font-semibold text-warning-text">
          {waiting === 1 ? "1 receipt still needs an account. It stays here until you choose one." : `${waiting} receipts still need an account. They stay here until you choose one.`}
        </p>
      ) : null}
    </Card>
  );
}

export function ReceiptList({ rows }: { rows: ReceiptListRow[] }) {
  const [tab, setTab] = useState<Tab>("to_hand_in");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");
  const years = [...new Set(rows.flatMap((r) => (r.date ? [r.date.slice(0, 4)] : [])))].sort().reverse();
  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (!year || r.date?.startsWith(year)) &&
      (!q || [r.vendor, accountWords(r) ?? "", ...r.accounts.map((a) => a.name), formatCents(r.totalCents), dayWords(r.date)].join(" ").toLowerCase().includes(q)),
  );
  const toCheck = shown.filter((r) => r.draft);
  const saved = shown.filter((r) => !r.draft);
  const inTab: Record<Tab, ReceiptListRow[]> = {
    to_hand_in: saved.filter((r) => r.state === "to_hand_in"),
    handed_in: saved.filter((r) => r.state === "handed_in"),
    paid_back: saved.filter((r) => r.state === "paid_back" || r.state === "done"),
  };
  // The card counts everything waiting, whatever is searched for.
  const waiting = rows.filter((r) => !r.draft && r.state === "to_hand_in");
  const ready = waiting.filter((r) => r.accounts.length > 0);

  if (!rows.length) {
    return (
      <Card bodyClassName="p-0">
        <EmptyState icon={<Receipt size={20} />} title="No receipts yet" hint="Add a photo or a file of a receipt to start." />
      </Card>
    );
  }
  const none = q || year ? "Nothing matches." : tab === "to_hand_in" ? "Nothing to hand in." : tab === "handed_in" ? "Nothing handed in." : "Nothing paid back yet.";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <input type="search" aria-label="Search receipts" placeholder="Search" className={input} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="w-36 shrink-0">
          <select aria-label="Year" className={select} value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
      {toCheck.length ? (
        <section aria-labelledby="check-heading" className="flex flex-col gap-2">
          <h2 id="check-heading">Needs checking</h2>
          <Card bodyClassName="p-0">
            <ul className="divide-y divide-divider">
              {toCheck.map((r) => (
                <Row key={r.id} row={r} />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
      <div className="grid items-start gap-4 min-[1000px]:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-2">
          <div>
            <SegmentedControl
              label="Which receipts"
              selected={tab}
              onSelect={(key) => setTab(key as Tab)}
              segments={[
                { key: "to_hand_in", label: `To hand in · ${inTab.to_hand_in.length}` },
                { key: "handed_in", label: "Handed in" },
                { key: "paid_back", label: "Paid back" },
              ]}
            />
          </div>
          <Card bodyClassName="p-0">
            {inTab[tab].length ? (
              <ul className="divide-y divide-divider">
                {inTab[tab].map((r) => (
                  <Row key={r.id} row={r} />
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-text-muted">{none}</p>
            )}
          </Card>
        </div>
        {ready.length || waiting.length ? (
          <div className="max-[999px]:order-first">
            <Ready rows={ready} waiting={waiting.length - ready.length} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
