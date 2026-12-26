"use client";

import { useState } from "react";
import { ChevronDown } from "@/components/icons/icons";
import { input, secondaryButton } from "@/components/controls/styles";
import type { Account } from "@/data/access/receipts-add";
import type { Suggestion } from "@/data/receipts/suggest";
import { Dialog } from "@/components/dialogs/dialog";

/** Chooses an account from one year's chart: the suggestions first, then search by number or name. */
export function AccountPicker({
  label,
  value,
  accounts,
  suggestions,
  onChange,
  invalid,
}: {
  label: string;
  /** The account number, or "" for none yet. */
  value: string;
  accounts: Account[];
  suggestions: Suggestion[];
  onChange: (number: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = accounts.find((a) => a.number === value);
  const q = query.trim().toLowerCase();
  const list = accounts.filter((a) => !a.retired && (!q || `${a.number} ${a.name} ${a.group ?? ""}`.toLowerCase().includes(q)));
  const suggested = q
    ? []
    : suggestions.flatMap((s) => {
        const account = accounts.find((a) => a.id === s.accountId);
        return account ? [{ account, reason: s.reason }] : [];
      });
  const pick = (number: string) => {
    onChange(number);
    setOpen(false);
    setQuery("");
  };
  const option = (a: Account, reason?: string) => (
    <li key={a.id}>
      <button type="button" className="block min-h-11 w-full px-2 py-2 text-left text-sm hover:bg-surface-subtle" aria-pressed={a.number === value} onClick={() => pick(a.number)}>
        <span className="font-semibold">
          {a.number} {a.name}
        </span>
        {reason || a.group ? <span className="block text-[13px] text-text-muted">{reason ?? a.group}</span> : null}
      </button>
    </li>
  );
  return (
    <>
      <button type="button" aria-label={`${label}: ${chosen ? `${chosen.number} ${chosen.name}` : "Choose an account"}`} className={`${input} flex items-center justify-between gap-2 text-left ${invalid ? "border-danger-solid" : ""}`} onClick={() => setOpen(true)} data-testid="account-button" data-guide={value ? undefined : "account"}>
        <span className={`truncate ${chosen ? "" : "text-text-muted"}`}>{chosen ? `${chosen.number} ${chosen.name}` : "Choose an account"}</span>
        <ChevronDown size={16} className="shrink-0 text-text-muted" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Account" testId="account-dialog">
        <input type="search" aria-label="Search accounts by number or name" placeholder="Number or name" className={input} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="mt-2 max-h-[50dvh] overflow-auto">
          {suggested.length ? (
            <>
              <h3 className="px-2 pt-2">Suggested</h3>
              <ul className="divide-y divide-divider">{suggested.map((s) => option(s.account, s.reason))}</ul>
              <h3 className="px-2 pt-3">All accounts</h3>
            </>
          ) : null}
          <ul className="divide-y divide-divider">{list.map((a) => option(a))}</ul>
          {!list.length ? <p className="px-2 py-4 text-sm text-text-muted">{accounts.length ? "No account matches." : "There is no chart of accounts yet."}</p> : null}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          {value ? (
            <button type="button" className={secondaryButton} onClick={() => pick("")}>
              No account yet
            </button>
          ) : null}
          <button type="button" className={secondaryButton} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </Dialog>
    </>
  );
}
