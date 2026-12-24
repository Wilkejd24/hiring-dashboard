"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card } from "@/app/ui/card";
import { Chip } from "@/app/ui/chip";
import { ChevronRight, Receipt } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { button, input } from "@/app/ui/styles";
import type { ReceiptListRow } from "@/src/access/receipts-add";
import type { ActionResult } from "@/src/core/result";
import { NO_FILTERS, activeFilters, matchesFilters, type ListFilters, type SavedFilter } from "@/src/receipts/list-filters";
import { formatCents } from "@/src/receipts/money";
import { shownState, type PaidBy } from "@/src/receipts/model";
import { Dialog, ErrorBox, announceSaved } from "../../roles/ui";
import { SwipeRow } from "../swipe-row";
import { WaitingUploads } from "../waiting-uploads";
import { handInAction } from "../hand-in/actions";
import { dayWords } from "../words";
import { deleteReceiptAction, putBackReceiptAction, setReceiptPaidByAction } from "./check/[id]/actions";
import { FilterSheet, big, choice } from "./filter-sheet";
import { DownloadList, HandInList, SavedFilters } from "./list-actions";

/**
 * My receipts (story 21.2), in the old app's order: the tabs, search and filters, what is waiting for the person, then
 * the rows, each with its amount and state, swiped or tapped for more.
 */

type Tab = "to_hand_in" | "handed_in" | "paid_back";

const tabOf = (r: ReceiptListRow, financeInUse: boolean): Tab => {
  const state = shownState(r.state, financeInUse);
  return state === "done" ? "paid_back" : state;
};
const stateWords = (r: ReceiptListRow, financeInUse: boolean) => ({ to_hand_in: "Not handed in", handed_in: "Handed in", paid_back: "Paid back", done: "Done" })[shownState(r.state, financeInUse)];
const accountWords = (r: ReceiptListRow) =>
  r.accounts.length === 0 ? null : r.accounts.length === 1 ? `${r.accounts[0]!.number} ${r.accounts[0]!.name}` : `Split: ${r.accounts.map((a) => a.number).join(", ")}`;
const titleOf = (r: ReceiptListRow) => r.vendor || "Untitled";
const subOf = (r: ReceiptListRow) => [dayWords(r.date), accountWords(r), r.handedInDay ? `handed in ${dayWords(r.handedInDay)}` : ""].filter(Boolean).join(" · ");
const sum = (rows: ReceiptListRow[]) => rows.reduce((total, r) => total + (r.totalCents ?? 0), 0);
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const amount = (cents: number | null) => (cents === null ? "No total" : formatCents(cents));

function Draft({ row }: { row: ReceiptListRow }) {
  return (
    <li data-testid="receipt-row">
      <Link href={`/receipts/check/${row.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline">
        {row.thumbFileId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/receipts/files/${row.thumbFileId}?v=thumbnail`} alt="" className="size-12 shrink-0 rounded-(--radius) border border-border object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-(--radius) bg-surface-sunken text-text-muted">
            <Receipt size={20} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold">{row.vendor || (row.reading === "pending" ? "Being read" : "New receipt")}</span>
          <span className="block text-[13px] text-text-muted">
            {dayWords(row.date)} · {amount(row.totalCents)} · needs review
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-accent">
          Review
          <ChevronRight size={16} />
        </span>
      </Link>
    </li>
  );
}

function Row({ row, financeInUse, onMore, onPaidBy, onDelete }: { row: ReceiptListRow; financeInUse: boolean; onMore: () => void; onPaidBy: () => void; onDelete: () => void }) {
  const open = row.state === "to_hand_in";
  // Story 21.12: handed in or not, as in the old app; Finance locks it.
  const mine = open || !financeInUse;
  return (
    <li data-testid="receipt-row">
      <SwipeRow
        right={
          mine
            ? [
                { label: row.paidBy === "own" ? "Church card" : "My own money", tone: "soft", onAct: onPaidBy },
                { label: "Delete", tone: "danger", onAct: onDelete },
              ]
            : []
        }
      >
        <div className="flex min-h-16 items-center gap-2 pr-3 hover:bg-surface-subtle">
          <Link href={`/receipts/check/${row.id}`} className="flex min-w-0 flex-1 flex-col justify-center self-stretch py-3 pl-4 text-text no-underline hover:no-underline">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-base font-semibold">{titleOf(row)}</span>
              {row.paidBy === "own" ? <span className="shrink-0 rounded-(--radius) bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-soft-text">Pay me back</span> : null}
            </span>
            <span className="block truncate text-[13px] text-text-muted">{subOf(row)}</span>
            {row.sentBackNote ? <span className="block text-[13px] font-semibold text-warning-text">Sent back: {row.sentBackNote}</span> : null}
            {row.accounts.length === 0 ? (
              <span className="mt-1">
                <Chip variant="warning">Needs account</Chip>
              </span>
            ) : null}
          </Link>
          <div className="flex shrink-0 flex-col items-end py-1">
            <span className="text-base font-semibold tabular-nums">{amount(row.totalCents)}</span>
            <button type="button" aria-haspopup="dialog" aria-label={`${stateWords(row, financeInUse)}. More for ${titleOf(row)}`} onClick={onMore} className="inline-flex min-h-11 items-center">
              <Chip variant={open ? "neutral" : "success"}>{stateWords(row, financeInUse)} ▾</Chip>
            </button>
          </div>
        </div>
      </SwipeRow>
    </li>
  );
}

/** Every action of a row, so nothing is swipe-only: paid with, open, delete. */
function MoreSheet({ row, financeInUse, step, onStep, onClose, onDone }: { row: ReceiptListRow; financeInUse: boolean; step: "more" | "delete"; onStep: (s: "more" | "delete") => void; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const open = row.state === "to_hand_in";
  const mine = open || !financeInUse;
  const checked = !row.draft && row.totalCents !== null && row.date !== null;
  // Story 21.11: as in the old app, only Finance needs the account.
  const ready = checked && (row.accounts.length > 0 || !financeInUse);

  function act(run: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) {
    setError("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError("Couldn’t save the change. Check your connection and try again.");
      if (!result.ok) return setError(result.error.message);
      announceSaved(done);
      after?.();
      onDone();
    });
  }

  return (
    <Dialog open onClose={onClose} title={`${titleOf(row)} · ${amount(row.totalCents)}`} testId="receipt-sheet">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-muted">{subOf(row)}</p>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        {step === "delete" ? (
          <>
            <p className="text-base font-semibold">Delete this receipt? Its photos are deleted too.</p>
            {open ? null : <p className="text-sm text-text-muted">It also leaves what you handed in. A PDF already made or emailed doesn’t change.</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={big("danger")} disabled={pending} onClick={() => act(() => deleteReceiptAction(row.id), "Deleted", onClose)}>
                Delete
              </button>
              <button type="button" className={big("secondary")} disabled={pending} onClick={() => onStep("more")}>
                Keep
              </button>
            </div>
          </>
        ) : (
          <>
            {open ? (
              <div>
                <p id="sheet-status" className="mb-1.5 text-sm font-semibold">
                  Status
                </p>
                <div role="group" aria-labelledby="sheet-status" className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed="true" className={choice(true)}>
                    Not handed in
                  </button>
                  {/* As the old app: this one receipt can be handed in from here (story 21.4). */}
                  <button type="button" aria-pressed="false" className={`${choice(false)} disabled:opacity-50`} disabled={pending || !ready} onClick={() => act(() => handInAction({ receiptIds: [row.id], tripIds: [], totalCents: row.totalCents! }), "Handed in", onClose)}>
                    Handed in
                  </button>
                </div>
                {ready ? null : <p className="mt-1.5 text-[13px] text-text-muted">{checked || financeInUse ? "It needs an account before it can be handed in." : "Check it before it can be handed in."}</p>}
              </div>
            ) : mine ? (
              <div>
                <p id="sheet-status" className="mb-1.5 text-sm font-semibold">
                  Status
                </p>
                <div role="group" aria-labelledby="sheet-status" className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed="false" className={choice(false)} disabled={pending} onClick={() => act(() => putBackReceiptAction(row.id), "Put back", onClose)}>
                    Not handed in
                  </button>
                  <button type="button" aria-pressed="true" className={choice(true)}>
                    Handed in
                  </button>
                </div>
                <p className="mt-1.5 text-[13px] text-text-muted">A PDF already made or emailed doesn’t change.</p>
              </div>
            ) : null}
            {mine ? (
              <div>
                <p id="sheet-paid" className="mb-1.5 text-sm font-semibold">
                  Paid with
                </p>
                <div role="group" aria-labelledby="sheet-paid" className="flex flex-wrap gap-2">
                  {(
                    [
                      ["church_card", "Church card"],
                      ["own", "My own money"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={row.paidBy === key}
                      className={choice(row.paidBy === key)}
                      disabled={pending}
                      onClick={() => row.paidBy !== key && act(() => setReceiptPaidByAction(row.id, key), "Saved")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <Link href={`/receipts/check/${row.id}`} className={big("secondary")}>
              Open receipt
            </Link>
            {mine ? (
              <button type="button" className={big("secondary")} onClick={() => onStep("delete")}>
                Delete
              </button>
            ) : null}
            <button type="button" className={`${button({ variant: "ghost" })} min-h-11 w-full`} onClick={onClose}>
              Close
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}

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

      {practice ? null : <WaitingUploads userId={userId} show={plain} drafts={drafts.length ? drafts.map((r) => <Draft key={r.id} row={r} />) : null} />}

      {list.length ? (
        <Card className="overflow-hidden" bodyClassName="p-0">
          <ul className="divide-y divide-divider">
            {list.map((r) => (
              <Row key={r.id} row={r} financeInUse={financeInUse} onMore={() => setSheet({ id: r.id, step: "more" })} onPaidBy={() => void flip(r)} onDelete={() => setSheet({ id: r.id, step: "delete" })} />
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
