"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/display/card";
import Link from "@/components/controls/link";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { button, input } from "@/components/controls/styles";
import type { ReceiptListRow } from "@/data/access/receipts-add";
import { NO_FILTERS, activeFilters, matchesFilters, type ListFilters, type SavedFilter } from "@/data/receipts/list-filters";
import { formatCents } from "@/data/receipts/money";
import { ErrorBox } from "@/components/forms/form-messages";
import { WaitingUploads } from "../waiting-uploads";
import { dayWords } from "@/components/receipts/words";
import { setReceiptPaidByAction } from "./check/[id]/actions";
import { FilterSheet } from "./filter-sheet";
import { DownloadList, HandInList, SavedFilters } from "./list-actions";
import { amount, accountWords, sum, tabOf, type Tab } from "./row-words";
import { DraftRow } from "./draft-row";
import { ReceiptRow } from "./receipt-row";
import { MoreSheet } from "./more-sheet";

/**
 * My receipts (story 21.2), in the old app's order: the tabs, search and filters, what is waiting for the person, then
 * the rows, each with its amount and state, swiped or tapped for more.
 */

/**
 * `practice` (story 19.10): made-up rows, so what waits on this phone is neither shown nor sent, and nothing is kept,
 * handed in or downloaded. `start` is every status when Home's "View all" brought the person here.
 */
export function ReceiptList({ rows, userId, financeInUse, practice = false, saved: kept = [], start }: { rows: ReceiptListRow[]; userId: string; financeInUse: boolean; practice?: boolean; saved?: SavedFilter[]; start?: "any" }) {
  const router = useRouter();
  const [filters, setFilters] = useState<ListFilters>({ ...NO_FILTERS, status: start ?? "to_hand_in" });
  const [savedFilters, setSavedFilters] = useState(kept);
  const [filtering, setFiltering] = useState(false);
  const [sheet, setSheet] = useState<{ id: string; step: "more" | "delete" } | null>(null);
  const [error, setError] = useState("");

  const accounts = [...new Map(rows.flatMap((r) => r.accounts.map((a) => [a.number, a.name] as const)))].sort(([a], [b]) => a.localeCompare(b, "en-US", { numeric: true }));
  const vendors = [...new Set(rows.flatMap((r) => (r.vendor ? [r.vendor] : [])))].sort((a, b) => a.localeCompare(b));
  // What no longer fits, in a filter kept from before, is left out: an account no receipt has, a state Finance took with it.
  const applied: ListFilters = {
    ...filters,
    account: accounts.some(([number]) => number === filters.account) ? filters.account : "",
    status: filters.status === "paid_back" && !financeInUse ? "handed_in" : filters.status,
  };
  const tab = applied.status === "any" ? "" : applied.status;
  const q = applied.q.trim().toLowerCase();
  const active = activeFilters(applied);
  const narrowed = q !== "" || active > 0;
  const shown = rows.filter(
    (r) =>
      matchesFilters(r, applied) &&
      (!q || [r.vendor, r.purpose, r.paymentMethod ?? "", accountWords(r) ?? "", ...r.accounts.map((a) => a.name), amount(r.totalCents), dayWords(r.date)].join(" ").toLowerCase().includes(q)),
  );
  const saved = shown.filter((r) => !r.draft);
  const list = tab ? saved.filter((r) => tabOf(r, financeInUse) === tab) : saved;
  // What still needs checking has no date, account or state to filter by: only the first tab and "Any status" show it,
  // with nothing else narrowing the list ("Any status" itself counts as one filter).
  const plain = !q && (tab === "to_hand_in" ? active === 0 : !tab && active === 1);
  const drafts = plain ? rows.filter((r) => r.draft) : [];
  const toHandIn = rows.filter((r) => !r.draft && r.state === "to_hand_in").length;
  const current = sheet ? rows.find((r) => r.id === sheet.id) : undefined;

  async function flip(r: ReceiptListRow) {
    setError("");
    const result = await setReceiptPaidByAction(r.id, r.paidBy === "own" ? "church_card" : "own").catch(() => null);
    if (!result?.ok) return setError(result?.error.message ?? "Couldn’t save the change. Check your connection and try again.");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <SegmentedControl
          label="Status"
          block
          selected={tab}
          onSelect={(key) => setFilters({ ...filters, status: key as Tab })}
          segments={[
            { key: "to_hand_in", label: toHandIn ? `To hand in · ${toHandIn}` : "To hand in" },
            { key: "handed_in", label: "Handed in" },
            ...(financeInUse ? [{ key: "paid_back", label: "Paid back" }] : []),
          ]}
        />
      </div>
      <div className="flex gap-2">
        <input type="search" aria-label="Search receipts" placeholder="Search vendor, notes…" className={`${input} min-h-12`} maxLength={200} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <button type="button" aria-haspopup="dialog" className={`${button({ variant: "secondary" })} min-h-12 shrink-0`} onClick={() => setFiltering(true)}>
          Filters{active ? ` (${active})` : ""}
        </button>
      </div>
      {practice ? null : <SavedFilters saved={savedFilters} current={applied} narrowed={narrowed} onSaved={setSavedFilters} onPick={setFilters} />}
      {list.length ? (
        <p className="text-sm text-text-muted" data-testid="list-total">
          <span className="font-semibold text-text">{list.length}</span> {list.length === 1 ? "receipt" : "receipts"} · <span className="font-semibold text-text">{formatCents(sum(list))}</span>
        </p>
      ) : null}
      {list.length && !practice ? (
        <div className="-mt-2 flex flex-wrap gap-x-4">
          <HandInList rows={list} financeInUse={financeInUse} onDone={() => router.refresh()} />
          <DownloadList rows={list} />
        </div>
      ) : null}
      {tab === "handed_in" && list.some((r) => r.state === "handed_in") ? (
        <Link href="/receipts/hand-in" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent">
          Undo or get the PDF
        </Link>
      ) : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}

      {practice ? null : <WaitingUploads userId={userId} show={plain} drafts={drafts.length ? drafts.map((r) => <DraftRow key={r.id} row={r} />) : null} />}

      {list.length ? (
        <Card className="overflow-hidden" bodyClassName="p-0">
          <ul className="divide-y divide-divider">
            {list.map((r) => (
              <ReceiptRow key={r.id} row={r} financeInUse={financeInUse} onMore={() => setSheet({ id: r.id, step: "more" })} onPaidBy={() => void flip(r)} onDelete={() => setSheet({ id: r.id, step: "delete" })} />
            ))}
          </ul>
        </Card>
      ) : drafts.length ? null : (
        <Card>
          <div className="py-4 text-center">
            <p className="text-base font-semibold">
              {narrowed ? "No receipts match these filters" : tab === "handed_in" ? (financeInUse ? "Nothing handed in and waiting" : "Nothing handed in yet") : tab === "paid_back" ? "Nothing paid back yet" : "Nothing to hand in"}
            </p>
            <p className="mt-1 text-sm text-text-muted">{narrowed ? "Try removing a filter or a word." : "Tap the add button to snap a photo of a receipt. We’ll fill in the details."}</p>
          </div>
        </Card>
      )}

      {filtering ? (
        <FilterSheet
          value={applied}
          accounts={accounts}
          vendors={vendors}
          financeInUse={financeInUse}
          onClose={() => setFiltering(false)}
          onApply={(f) => {
            setFilters(f);
            setFiltering(false);
          }}
        />
      ) : null}
      {current && sheet ? (
        <MoreSheet row={current} financeInUse={financeInUse} step={sheet.step} onStep={(step) => setSheet({ id: sheet.id, step })} onClose={() => setSheet(null)} onDone={() => router.refresh()} />
      ) : null}
    </div>
  );
}
