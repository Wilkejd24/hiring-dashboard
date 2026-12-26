"use client";

// The form that imports a list into a year's chart: what would change is shown before anything is saved.

import { useState } from "react";
import type { ImportMode, ImportPreview } from "@/data/access/receipts-setup";
import { IMPORT_MAX_CHARS } from "@/data/receipts/model";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { applyImportAction, previewImportAction } from "./actions";
import { label } from "./field-label";
import { useSave } from "@/components/forms/use-save";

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
export function ImportForm({ year, close }: { year: number; close: () => void }) {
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
