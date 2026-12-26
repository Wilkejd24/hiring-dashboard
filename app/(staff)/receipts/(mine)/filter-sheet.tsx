"use client";

import { useState } from "react";
import { button, input, select } from "@/components/controls/styles";
import { churchDate } from "@/data/core/church-date";
import { NO_FILTERS, type ListFilters } from "@/data/receipts/list-filters";
import { Dialog } from "@/components/dialogs/dialog";

/** The old app's filters of its list (story 21.12). */

export const big = (variant: "primary" | "secondary" | "danger") => `${button({ variant })} min-h-12 w-full text-base`;
export const choice = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-(--radius) border px-3.5 text-sm ${on ? "border-text bg-text font-semibold text-surface" : "border-border bg-surface text-text hover:bg-surface-sunken"}`;

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (year: number, month: number) => `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;

function presets(today: string) {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const before = month === 1 ? [year - 1, 12] : [year, month - 1];
  const of = (y: number, m: number) => ({ from: `${y}-${pad(m)}-01`, to: lastDay(y, m) });
  return [
    { label: "This month", ...of(year, month) },
    { label: "Last month", ...of(before[0]!, before[1]!) },
    { label: "This year", from: `${year}-01-01`, to: `${year}-12-31` },
    { label: "Last year", from: `${year - 1}-01-01`, to: `${year - 1}-12-31` },
  ];
}

export function FilterSheet({
  value,
  accounts,
  vendors,
  financeInUse,
  onApply,
  onClose,
}: {
  value: ListFilters;
  accounts: [string, string][];
  vendors: string[];
  financeInUse: boolean;
  onApply: (f: ListFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const set = (change: Partial<ListFilters>) => setDraft((d) => ({ ...d, ...change }));
  const label = "flex min-w-0 flex-col gap-1.5 text-sm font-semibold";
  const field = `${input} min-h-12`;
  return (
    <Dialog open onClose={onClose} title="Filters" testId="filter-sheet">
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Dates" className="flex flex-wrap gap-2">
          {presets(churchDate(new Date())).map((p) => {
            const on = draft.from === p.from && draft.to === p.to;
            return (
              <button key={p.label} type="button" aria-pressed={on} className={choice(on)} onClick={() => set(on ? { from: "", to: "" } : { from: p.from, to: p.to })}>
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            From
            <input type="date" className={field} value={draft.from} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className={label}>
            To
            <input type="date" className={field} value={draft.to} onChange={(e) => set({ to: e.target.value })} />
          </label>
        </div>
        <label className={label}>
          Account
          <select className={select} value={draft.account} onChange={(e) => set({ account: e.target.value })}>
            <option value="">All accounts</option>
            {accounts.map(([number, name]) => (
              <option key={number} value={number}>
                {number} {name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Vendor
          <input className={field} list="filter-vendors" autoComplete="off" maxLength={200} value={draft.vendor} onChange={(e) => set({ vendor: e.target.value })} />
          <datalist id="filter-vendors">
            {vendors.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <label className={label}>
          Status
          <select className={select} value={draft.status} onChange={(e) => set({ status: e.target.value as ListFilters["status"] })}>
            <option value="any">Any status</option>
            <option value="to_hand_in">To hand in</option>
            <option value="handed_in">Handed in</option>
            {financeInUse ? <option value="paid_back">Paid back</option> : null}
          </select>
        </label>
        <label className={label}>
          Paid with
          <select className={select} value={draft.paidBy} onChange={(e) => set({ paidBy: e.target.value as ListFilters["paidBy"] })}>
            <option value="">Either</option>
            <option value="church_card">Church card</option>
            <option value="own">My own money</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            Least amount
            <input inputMode="decimal" className={field} maxLength={20} value={draft.min} onChange={(e) => set({ min: e.target.value })} />
          </label>
          <label className={label}>
            Most amount
            <input inputMode="decimal" className={field} maxLength={20} value={draft.max} onChange={(e) => set({ max: e.target.value })} />
          </label>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-accent" checked={draft.noAccount} onChange={(e) => set({ noAccount: e.target.checked })} />
          Only with no account
        </label>
        <button type="button" className={big("primary")} onClick={() => onApply(draft)}>
          Show
        </button>
        <button type="button" className={big("secondary")} onClick={() => onApply({ ...NO_FILTERS, q: value.q })}>
          Clear filters
        </button>
      </div>
    </Dialog>
  );
}
