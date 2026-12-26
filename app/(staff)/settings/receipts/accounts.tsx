"use client";

// A year's chart of accounts: the list, searched, with retiring, and the dialogs that change it.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/display/card";
import type { Account, ChartYear } from "@/data/access/receipts-setup";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { inputClass, secondaryButton, textButton } from "@/components/controls/styles";
import { AccountForm } from "./account-form";
import { setAccountRetiredAction } from "./actions";
import { YearForm } from "./chart-year-form";
import { label } from "./field-label";
import { ImportForm } from "./import-accounts-form";
import { useSave } from "@/components/forms/use-save";

type Open = { kind: "add" } | { kind: "rename"; account: Account } | { kind: "year" } | { kind: "import" };

export function Accounts({ years, year, accounts, thisYear }: { years: ChartYear[]; year: number | null; accounts: Account[]; thisYear: number }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [search, setSearch] = useState("");
  const [showRetired, setShowRetired] = useState(false);
  const { save, pending, error } = useSave();
  const needle = search.trim().toLowerCase();
  const retired = accounts.filter((a) => a.retired).length;
  const shown = accounts.filter((a) => (showRetired || !a.retired) && (!needle || `${a.number} ${a.name} ${a.group ?? ""}`.toLowerCase().includes(needle)));
  const close = () => setOpen(null);
  const showYear = (y: number) => router.push(`/settings/receipts/accounts?year=${y}`);

  return (
    <>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex flex-wrap items-end gap-2">
        {year !== null ? (
          <div className="w-32">
            <label htmlFor="chart-year" className={label}>
              Year
            </label>
            <select id="chart-year" className={inputClass} value={year} onChange={(e) => showYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button type="button" className={secondaryButton} onClick={() => setOpen({ kind: "year" })}>
          Add a year
        </button>
        {year !== null ? (
          <button type="button" className={secondaryButton} onClick={() => setOpen({ kind: "import" })}>
            Import
          </button>
        ) : null}
      </div>

      {year === null ? (
        <Card>
          <p className="m-0 text-sm text-text-muted">No chart of accounts yet. Add a year to start.</p>
        </Card>
      ) : (
        <Card
          title={`${year} accounts`}
          count={accounts.length - retired}
          data-testid="chart-accounts"
          actions={
            <button type="button" className={secondaryButton} onClick={() => setOpen({ kind: "add" })}>
              Add account
            </button>
          }
        >
          {accounts.length === 0 ? (
            <p className="m-0 text-sm text-text-muted">No accounts in {year} yet. Add one, or import your list.</p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <input type="search" aria-label="Search accounts" placeholder="Search by number, name or group" className={`${inputClass} max-w-80`} value={search} onChange={(e) => setSearch(e.target.value)} />
                {retired > 0 ? (
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 accent-accent" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />
                    Show retired ({retired})
                  </label>
                ) : null}
              </div>
              {shown.length === 0 ? (
                <p className="m-0 py-3 text-sm text-text-muted">No account matches.</p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {shown.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-divider py-2.5 first:border-t-0" data-testid="account-row">
                      <span className="w-16 shrink-0 font-semibold tabular-nums">{a.number}</span>
                      <span className="min-w-0 flex-1">
                        <span className={`block break-words ${a.retired ? "text-text-muted" : ""}`}>
                          {a.name}
                          {a.retired ? <span className="ml-2 text-[13px] font-semibold">Retired</span> : null}
                        </span>
                        {a.group ? <span className="block break-words text-[13px] text-text-muted">{a.group}</span> : null}
                      </span>
                      <span className="flex items-center gap-1 max-[759px]:basis-full max-[759px]:justify-end">
                        <button type="button" className={textButton} onClick={() => setOpen({ kind: "rename", account: a })}>
                          Rename<span className="sr-only"> {a.number}</span>
                        </button>
                        <button
                          type="button"
                          className={textButton}
                          disabled={pending}
                          onClick={() => save(() => setAccountRetiredAction(a.id, !a.retired), a.retired ? "Account brought back" : "Account retired")}
                        >
                          {a.retired ? "Bring back" : "Retire"}
                          <span className="sr-only"> {a.number}</span>
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}

      <Dialog open={open?.kind === "add" || open?.kind === "rename"} onClose={close} title={open?.kind === "rename" ? `Rename ${open.account.number}` : "Add account"}>
        {year !== null ? <AccountForm year={year} account={open?.kind === "rename" ? open.account : null} close={close} /> : null}
      </Dialog>
      <Dialog open={open?.kind === "year"} onClose={close} title="Add a year">
        <YearForm
          suggested={years.length ? years[0]!.year + 1 : thisYear}
          copyable={years.find((y) => y.active > 0)?.year ?? null}
          done={(y) => {
            close();
            showYear(y);
          }}
          close={close}
        />
      </Dialog>
      <Dialog open={open?.kind === "import"} onClose={close} title={`Import the ${year} chart`} wide>
        {year !== null ? <ImportForm year={year} close={close} /> : null}
      </Dialog>
    </>
  );
}
