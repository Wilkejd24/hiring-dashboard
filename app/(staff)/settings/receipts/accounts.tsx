"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/app/ui/card";
import type { Account, ChartYear, ImportMode, ImportPreview } from "@/src/access/receipts-setup";
import { ACCOUNT_GROUP_MAX, ACCOUNT_NAME_MAX, ACCOUNT_NUMBER_MAX, IMPORT_MAX_CHARS } from "@/src/receipts/model";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useChanged, useUnsavedGuard } from "../../roles/ui";
import { addAccountAction, addChartYearAction, applyImportAction, previewImportAction, renameAccountAction, setAccountRetiredAction } from "./actions";
import { useSave } from "./use-save";

const label = "mb-1 block text-sm font-semibold";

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

function Buttons({ close, pending, submit }: { close: () => void; pending: boolean; submit: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={secondaryButton} onClick={close}>
        Cancel
      </button>
      <button type="submit" className={primaryButton} disabled={pending}>
        {pending ? "Saving…" : submit}
      </button>
    </div>
  );
}

function AccountForm({ year, account, close }: { year: number; account: Account | null; close: () => void }) {
  const [number, setNumber] = useState(account?.number ?? "");
  const [name, setName] = useState(account?.name ?? "");
  const [group, setGroup] = useState(account?.group ?? "");
  const { save, pending, error } = useSave();
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged({ number, name, group }) && !pending, account ? "Discard your changes to this account?" : "Discard this unsaved account?");
  const described = (key: string) => ({ "aria-invalid": fields[key] ? true : undefined, "aria-describedby": fields[key] ? `account-${key}-error` : undefined });
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (account) save(() => renameAccountAction(account.id, { name, group }), "Account saved", close);
        else save(() => addAccountAction({ year, number, name, group }), "Account added", close);
      }}
    >
      {account ? null : (
        <div>
          <label htmlFor="account-number" className={label}>
            Number
          </label>
          <input id="account-number" inputMode="decimal" className={`${inputClass} max-w-40`} value={number} maxLength={ACCOUNT_NUMBER_MAX} onChange={(e) => setNumber(e.target.value)} {...described("number")} />
          <FieldError id="account-number-error" message={fields.number} />
        </div>
      )}
      <div>
        <label htmlFor="account-name" className={label}>
          Name
        </label>
        <input id="account-name" className={inputClass} value={name} maxLength={ACCOUNT_NAME_MAX} onChange={(e) => setName(e.target.value)} {...described("name")} />
        <FieldError id="account-name-error" message={fields.name} />
      </div>
      <div>
        <label htmlFor="account-group" className={label}>
          Group (optional)
        </label>
        <input id="account-group" className={inputClass} value={group} maxLength={ACCOUNT_GROUP_MAX} onChange={(e) => setGroup(e.target.value)} {...described("group")} />
        <FieldError id="account-group-error" message={fields.group} />
      </div>
      {error && error.code !== "invalid_input" ? <ErrorBox>{error.message}</ErrorBox> : null}
      <Buttons close={close} pending={pending} submit={account ? "Save" : "Add account"} />
    </form>
  );
}

function YearForm({ suggested, copyable, done, close }: { suggested: number; copyable: number | null; done: (year: number) => void; close: () => void }) {
  const [year, setYear] = useState(String(suggested));
  const [copy, setCopy] = useState(copyable !== null);
  const { save, pending, error } = useSave();
  useUnsavedGuard(useChanged({ year, copy }) && !pending, "Discard this unsaved year?");
  const fields = error?.fields ?? {};
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(() => addChartYearAction({ year, copyFrom: copy ? copyable : null }), "Year added", (d) => done(d.year));
      }}
    >
      <div>
        <label htmlFor="new-year" className={label}>
          Year
        </label>
        <input id="new-year" inputMode="numeric" className={`${inputClass} max-w-32`} value={year} maxLength={4} onChange={(e) => setYear(e.target.value)} aria-invalid={fields.year ? true : undefined} aria-describedby={fields.year ? "new-year-error" : undefined} />
        <FieldError id="new-year-error" message={fields.year} />
      </div>
      {copyable !== null ? (
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">Start with</legend>
          {[
            { value: true, text: `Copy the ${copyable} accounts` },
            { value: false, text: "Start empty" },
          ].map((o) => (
            <label key={o.text} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="radio" name="start-with" className="size-4 accent-accent" checked={copy === o.value} onChange={() => setCopy(o.value)} />
              {o.text}
            </label>
          ))}
        </fieldset>
      ) : null}
      <FieldError id="new-year-copy-error" message={fields.copyFrom} />
      {error && error.code !== "invalid_input" ? <ErrorBox>{error.message}</ErrorBox> : null}
      <Buttons close={close} pending={pending} submit="Add year" />
    </form>
  );
}

function Changes({ title, rows }: { title: string; rows: { number: string; text: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 className="m-0 text-sm">
        {title} ({rows.length})
      </h3>
      <ul className="m-0 max-h-40 list-none overflow-y-auto p-0 text-sm">
        {rows.map((r) => (
          <li key={r.number} className="flex gap-3 border-t border-divider py-1 first:border-t-0">
            <span className="w-16 shrink-0 tabular-nums">{r.number}</span>
            <span className="min-w-0 break-words">{r.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Paste or choose a file, see what would change, then save. Nothing is saved before that, and nothing is deleted. */
function ImportForm({ year, close }: { year: number; close: () => void }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<ImportMode>("add");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const { save, pending, error, setError } = useSave();
  useUnsavedGuard(text.trim() !== "" && !pending, "Discard this unsaved list?");
  const changed = () => {
    setPreview(null);
    setConfirmed(false);
    setError(null);
  };
  const look = () => {
    setConfirmed(false);
    save(() => previewImportAction({ year, mode, text }), null, setPreview);
  };
  const nothing = mode === "add" && preview?.fresh.length === 0;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor="import-file" className={label}>
          CSV file
        </label>
        <input
          id="import-file"
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          className="block w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-(--radius) file:border file:border-border-strong file:bg-surface file:px-3.5 file:font-semibold"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            changed();
            setText((await file.text()).slice(0, IMPORT_MAX_CHARS + 1));
          }}
        />
      </div>
      <div>
        <label htmlFor="import-text" className={label}>
          Or paste the list
        </label>
        <textarea
          id="import-text"
          rows={6}
          className={`${inputClass} py-2 font-mono`}
          value={text}
          placeholder={"6120 - Hospitality\n6130 - Missions"}
          onChange={(e) => {
            changed();
            setText(e.target.value);
          }}
        />
        <FieldError id="import-text-error" message={error?.fields.text} />
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="sr-only">What the list does</legend>
        {(
          [
            { value: "add", text: "Only add numbers that are new" },
            { value: "replace", text: `Make ${year} match the list: add, rename and retire` },
          ] as const
        ).map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name="import-mode"
              className="size-4 shrink-0 accent-accent"
              checked={mode === o.value}
              onChange={() => {
                changed();
                setMode(o.value);
              }}
            />
            {o.text}
          </label>
        ))}
      </fieldset>

      {preview ? (
        <div className="flex flex-col gap-3 rounded-(--radius) border border-border bg-surface-subtle p-3" data-testid="import-preview">
          <p className="m-0 text-sm font-semibold" role="status">
            Nothing is saved yet: {preview.fresh.length} to add, {preview.renamed.length} to rename, {preview.retire.length} to retire
            {preview.restored.length ? `, ${preview.restored.length} to bring back` : ""}
            {preview.regrouped.length ? `, ${preview.regrouped.length} to move to another group` : ""}.
          </p>
          <Changes title="Add" rows={preview.fresh.map((a) => ({ number: a.number, text: a.name }))} />
          <Changes title="Rename" rows={preview.renamed.map((a) => ({ number: a.number, text: `${a.current} → ${a.incoming}` }))} />
          <Changes title="Move to another group" rows={preview.regrouped.map((a) => ({ number: a.number, text: `${a.name}: ${a.current ?? "no group"} → ${a.incoming}` }))} />
          <Changes title="Retire" rows={preview.retire.map((a) => ({ number: a.number, text: a.name }))} />
          <Changes title="Bring back" rows={preview.restored.map((a) => ({ number: a.number, text: a.name }))} />
          <Changes title="Listed twice, first one kept" rows={preview.duplicates.map((d) => ({ number: d.number, text: `kept "${d.kept}", skipped "${d.skipped}"` }))} />
          {preview.ignoredLines ? <p className="m-0 text-sm text-text-muted">{preview.ignoredLines === 1 ? "1 line was" : `${preview.ignoredLines} lines were`} not read as an account.</p> : null}
          {preview.mostOfYear ? (
            <label className="flex min-h-11 items-start gap-2 text-sm font-semibold text-danger-text">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              This retires more than half of the {year} accounts. I mean to do that.
            </label>
          ) : null}
        </div>
      ) : null}
      {error && error.code !== "invalid_input" ? <ErrorBox>{error.message}</ErrorBox> : null}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={close}>
          Cancel
        </button>
        {preview && error?.code !== "stale" ? (
          <button
            type="button"
            className={primaryButton}
            disabled={pending || !!nothing || (preview.mostOfYear && !confirmed)}
            onClick={() =>
              save(
                () => applyImportAction({ year, mode, text, expected: preview.fingerprint, confirmRetire: confirmed }),
                null,
                (d) => {
                  announceSaved(`Imported: ${d.added} added, ${d.renamed} renamed, ${d.retired} retired`);
                  close();
                },
              )
            }
          >
            {pending ? "Saving…" : "Save these changes"}
          </button>
        ) : (
          <button type="button" className={primaryButton} disabled={pending || text.trim() === ""} onClick={look}>
            {pending ? "Reading…" : "Preview"}
          </button>
        )}
      </div>
    </div>
  );
}
