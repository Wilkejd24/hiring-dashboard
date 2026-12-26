"use client";

import { useState, useTransition } from "react";
import { input, select, textButton } from "@/components/controls/styles";
import type { ReceiptListRow } from "@/data/access/receipts-add";
import { SAVED_FILTER_NAME_MAX, type ListFilters, type SavedFilter } from "@/data/receipts/list-filters";
import { formatCents } from "@/data/receipts/money";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { handInAction } from "../hand-in/actions";
import { MAX_EXPORT, exportUrl } from "../hand-in/parts";
import { PdfLink } from "../open-pdf";
import { deleteFilterAction, saveFilterAction } from "./filter-actions";
import { big, choice } from "./filter-sheet";

/** What the old app did with the list it showed (story 21.12): keep the filter, hand all of it in, download it. */

const DOWN = "Couldn’t save the change. Check your connection and try again.";

/** The named filters, to tap, and the one now set, to keep under a name. */
export function SavedFilters({ saved, current, narrowed, onSaved, onPick }: { saved: SavedFilter[]; current: ListFilters; narrowed: boolean; onSaved: (saved: SavedFilter[]) => void; onPick: (f: ListFilters) => void }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(naming && name.trim() !== "" && !pending, "Discard this unsaved filter?");
  if (!saved.length && !narrowed) return null;

  function change(run: () => ReturnType<typeof saveFilterAction>, done: string) {
    setError("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result?.ok) return setError(result?.error.message ?? DOWN);
      onSaved(result.data.saved);
      announceSaved(done);
      setNaming(false);
      setDeleting("");
      setName("");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="saved-filters">
      {saved.map((s) => (
        <span key={s.name} className="inline-flex max-w-full items-center">
          <button type="button" className={`${choice(false)} max-w-full rounded-r-none`} onClick={() => onPick(s.filters)}>
            <span className="truncate">{s.name}</span>
          </button>
          <button type="button" aria-label={`Delete saved filter ${s.name}`} className={`${choice(false)} -ml-px rounded-l-none px-3`} onClick={() => setDeleting(s.name)}>
            ✕
          </button>
        </span>
      ))}
      {narrowed ? (
        <button type="button" className={`${textButton} min-h-11`} onClick={() => setNaming(true)}>
          Save filter
        </button>
      ) : null}
      <Dialog open={naming} onClose={() => (setNaming(false), setName(""))} title="Save this filter" testId="save-filter">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            change(() => saveFilterAction({ name, filters: current }), "Filter saved");
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Name
            <input className={`${input} min-h-12`} maxLength={SAVED_FILTER_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <button type="submit" className={big("primary")} disabled={pending || !name.trim()}>
            Save
          </button>
        </form>
      </Dialog>
      <Dialog open={deleting !== ""} onClose={() => setDeleting("")} title="Delete this saved filter?" testId="delete-filter">
        <div className="flex flex-col gap-3">
          <p className="text-sm">“{deleting}” goes. Your receipts stay as they are.</p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={big("danger")} disabled={pending} onClick={() => change(() => deleteFilterAction(deleting), "Deleted")}>
              Delete
            </button>
            <button type="button" className={big("secondary")} onClick={() => setDeleting("")}>
              Keep
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

/** Marks every ready receipt in the list as handed in, after saying how many. Nothing is emailed. */
export function HandInList({ rows, financeInUse, onDone }: { rows: ReceiptListRow[]; financeInUse: boolean; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const open = rows.filter((r) => r.state === "to_hand_in" && !r.draft);
  const ready = open.filter((r) => r.totalCents !== null && r.date !== null && (r.accounts.length > 0 || !financeInUse)).slice(0, 500);
  if (ready.length < 2) return null;
  const cents = ready.reduce((sum, r) => sum + r.totalCents!, 0);
  const left = open.length - ready.length;

  return (
    <>
      <button type="button" className={`${textButton} min-h-11`} onClick={() => setAsking(true)}>
        Mark {ready.length} handed in
      </button>
      <Dialog open={asking} onClose={() => setAsking(false)} title={`Mark ${ready.length} receipts handed in?`} testId="hand-in-list">
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            {formatCents(cents)} in all. Nothing is emailed.
            {left ? ` ${left} in this list still ${left === 1 ? "needs" : "need"} something and ${left === 1 ? "stays" : "stay"} as ${left === 1 ? "it is" : "they are"}.` : ""}
          </p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <button
            type="button"
            className={big("primary")}
            disabled={pending}
            onClick={() => {
              setError("");
              startTransition(async () => {
                const result = await handInAction({ receiptIds: ready.map((r) => r.id), tripIds: [], totalCents: cents }).catch(() => null);
                if (!result?.ok) return setError(result?.error.message ?? DOWN);
                announceSaved("Handed in");
                setAsking(false);
                onDone();
              });
            }}
          >
            Mark handed in
          </button>
          <button type="button" className={big("secondary")} onClick={() => setAsking(false)}>
            Cancel
          </button>
        </div>
      </Dialog>
    </>
  );
}

/** The list as a PDF or a spreadsheet, for one's records. It marks nothing. */
export function DownloadList({ rows }: { rows: ReceiptListRow[] }) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState(true);
  const [sort, setSort] = useState("date");
  if (!rows.length) return null;
  const list = rows.map((r) => r.id).join(",");
  const url = (kind: string) => exportUrl({ list, kind, summary: summary ? "1" : "0", sort });

  return (
    <>
      <button type="button" className={`${textButton} min-h-11`} onClick={() => setOpen(true)}>
        Download this list
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Download this list" testId="download-list">
        <div className="flex flex-col gap-3">
          {rows.length > MAX_EXPORT ? (
            <p className="text-sm">
              This list has {rows.length} receipts. Narrow it to {MAX_EXPORT} or fewer, with dates for instance, to download it.
            </p>
          ) : (
            <>
              <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                <input type="checkbox" className="size-5 accent-accent" checked={summary} onChange={(e) => setSummary(e.target.checked)} />
                Include a summary page
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Order
                <select className={select} value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="date">By date</option>
                  <option value="account">Grouped by account</option>
                </select>
              </label>
              <PdfLink href={url("pdf")} title="Your receipts" className={big("secondary")}>
                PDF
              </PdfLink>
              <div className="grid grid-cols-2 gap-2">
                <a className={big("secondary")} href={url("csv")} download>
                  CSV
                </a>
                <a className={big("secondary")} href={url("xlsx")} download>
                  Excel
                </a>
              </div>
            </>
          )}
          <button type="button" className={big("secondary")} onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      </Dialog>
    </>
  );
}
