"use client";

import Link from "@/app/ui/link";
import { useRef, useState, type DragEvent } from "react";
import type { ImportOutcome } from "@/src/access/import-confirm"; import type { ImportPreview, PreviewRow } from "@/src/access/import";
import { formatFileSize } from "@/src/core/document-types";
import {
  distinctValues,
  namesOutcomes,
  namesStages,
  outcomeChoices,
  preselectOutcome,
  preselectStage,
  SKIP_STAGE,
  type DistinctValue,
  type OutcomeChoice,
} from "@/src/core/import-values";
import {
  IMPORT_COLUMNS,
  IMPORT_COLUMNS_CSV,
  MAX_CSV_BYTES,
  notCsvMessage,
  readImportCsv,
  type ImportFile,
} from "@/src/core/import-format";
import { MAX_ZIP_FILES, ZIP_LIMIT_LABEL, zipFiles, zipLimitProblem, type ZipEntry } from "@/src/core/import-zip-rules";
import { listZip } from "@/src/core/import-zip";
import type { ActionResult } from "@/src/core/result";
import { roleStatusLabel, type RoleStatus } from "@/src/hiring/model";
import { formatDay } from "../../../format";
import { chipClass } from "@/app/ui/chip";
import { OutcomeBadge, RatingBadge } from "../../badges";
import { ErrorBox, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard } from "../../ui";

type Role = { id: string; title: string; status: RoleStatus; stages: { id: string; name: string }[] };
type Step = 1 | 2 | 3 | 4;
type Chip = "create" | "linked" | "skipped";

const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Choose file" },
  { n: 2, label: "Match stages" },
  { n: 3, label: "Review" },
  { n: 4, label: "Done" },
];

const NETWORK_FAILED = "Couldn't reach the server. Check your connection and try again.";
const FORBIDDEN = "Only the hiring manager can do that.";
/** F-R1: a confirm without a clear answer may have saved; a second Confirm would duplicate rows without email. */
const MAY_HAVE_SAVED = "The import may have saved. Check the role's candidate list before trying again.";
const OUTCOME_OPTION: Record<OutcomeChoice, string> = { declined: "Declined", withdrew: "Withdrew", hired: "Hired", none: "No outcome" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function post<T>(roleId: string, step: "preview" | "confirm", form: FormData): Promise<ActionResult<T>> {
  try {
    // The step is in the URL too, so a refusal recorded before the body is read names it (E02-REQ-43).
    const response = await fetch(`/imports/${roleId}?step=${step}`, { method: "POST", body: form });
    const body = (await response.json().catch(() => null)) as ActionResult<T> | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    return { ok: false, error: { code: "network", message: NETWORK_FAILED } };
  } catch {
    return { ok: false, error: { code: "network", message: NETWORK_FAILED } };
  }
}

/** "May 1, 2025" from "2025-05-01" (stored at 12:00 UTC, so the day never shifts). */
const showDay = (iso: string) => formatDay(new Date(`${iso}T12:00:00Z`));

function downloadColumns() {
  const url = URL.createObjectURL(new Blob([IMPORT_COLUMNS_CSV], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "import-columns.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The four-step import (E02-UX-79..88): 1 choose the CSV (and the Drive
 * folder ZIP), 2 match stages and outcomes, 3 review rows and files, 4 done.
 * Nothing is saved before the confirm on step 3; Back keeps every choice.
 */
export function ImportWizard({ role }: { role: Role }) {
  const [step, setStep] = useState<Step>(1);
  const [csv, setCsv] = useState<{ file: File; text: string; parsed: ImportFile } | null>(null);
  const [zip, setZip] = useState<{ file: File; entries: ZipEntry[] } | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [stageChoices, setStageChoices] = useState<Record<string, string>>({});
  const [outcomeChoicesState, setOutcomeChoices] = useState<Record<string, OutcomeChoice | "">>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [assignments, setAssignments] = useState<Record<string, number>>({});
  const [chip, setChip] = useState<Chip>("create");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportOutcome | null>(null);

  useUnsavedGuard(csv !== null && step < 4 && !pending && error !== MAY_HAVE_SAVED, "Discard this import?");

  const file = csv?.parsed ?? null;
  const stagesInFile: DistinctValue[] = file && namesStages(file) ? distinctValues(file.rows, "stage") : [];
  const outcomesInFile: DistinctValue[] = file && namesOutcomes(file)
    ? distinctValues(file.rows, "outcome").filter((o) => o.key !== "")
    : [];
  const needsMatching = stagesInFile.length > 0 || outcomesInFile.length > 0;
  const matchingDone =
    stagesInFile.every((s) => Boolean(stageChoices[s.key])) && outcomesInFile.every((o) => Boolean(outcomeChoicesState[o.key]));

  async function chooseCsv(chosen: File | undefined) {
    setCsvError(null);
    setZipError(null);
    setPreview(null);
    if (!chosen) return;
    const isCsv = /\.csv$/i.test(chosen.name) || chosen.type === "text/csv";
    if (!isCsv || chosen.size > MAX_CSV_BYTES) {
      setCsv(null);
      setCsvError(chosen.size > MAX_CSV_BYTES && isCsv ? "The CSV file is too large. Split it and import each part." : notCsvMessage(chosen.name));
      return;
    }
    let text: string;
    try {
      text = await chosen.text();
    } catch {
      setCsv(null);
      setCsvError(notCsvMessage(chosen.name));
      return;
    }
    const read = readImportCsv(text, chosen.name);
    if (!read.ok) {
      setCsv(null);
      setCsvError(read.message);
      return;
    }
    if (read.file.rows.length === 0) {
      setCsv(null);
      setCsvError("The CSV file has no rows to import.");
      return;
    }
    // E02-UX-82: exact names (any case) are pre-selected; every other menu starts empty.
    const stages: Record<string, string> = {};
    for (const s of namesStages(read.file) ? distinctValues(read.file.rows, "stage") : []) {
      stages[s.key] = preselectStage(s.label, role.stages) ?? "";
    }
    const outcomes: Record<string, OutcomeChoice | ""> = {};
    for (const o of namesOutcomes(read.file) ? distinctValues(read.file.rows, "outcome") : []) {
      if (o.key) outcomes[o.key] = preselectOutcome(o.label) ?? "";
    }
    setStageChoices(stages);
    setOutcomeChoices(outcomes);
    setAssignments({});
    setCsv({ file: chosen, text, parsed: read.file });
  }

  async function chooseZip(chosen: File | undefined) {
    setZipError(null);
    setPreview(null);
    setAssignments({});
    if (!chosen) {
      setZip(null);
      return;
    }
    if (!/\.zip$/i.test(chosen.name)) {
      setZip(null);
      setZipError(`“${chosen.name}” isn't a ZIP file. Download the Drive folder and choose the ZIP it gives you.`);
      return;
    }
    const bySize = zipLimitProblem(chosen.size, null);
    if (bySize) {
      setZip(null);
      setZipError(bySize);
      return;
    }
    try {
      const entries = listZip(new Uint8Array(await chosen.arrayBuffer()));
      const byCount = zipLimitProblem(chosen.size, entries);
      if (byCount) {
        setZip(null);
        setZipError(byCount);
        return;
      }
      setZip({ file: chosen, entries });
    } catch {
      setZip(null);
      setZipError("The ZIP file can't be read. Download the folder again and try again.");
    }
  }

  function baseForm(stepName: "preview" | "confirm") {
    const form = new FormData();
    form.append("step", stepName);
    form.append("csv", new File([csv!.text], csv!.file.name, { type: "text/csv" }));
    const stages: Record<string, string> = {};
    for (const s of stagesInFile) stages[s.key] = stageChoices[s.key];
    const outcomes: Record<string, string> = {};
    for (const o of outcomesInFile) outcomes[o.key] = outcomeChoicesState[o.key];
    form.append("choices", JSON.stringify({ stages, outcomes }));
    return form;
  }

  async function runPreview() {
    if (!csv) return;
    setPending(true);
    setError(null);
    const form = baseForm("preview");
    form.append("entries", JSON.stringify(zip?.entries ?? []));
    const res = await post<ImportPreview>(role.id, "preview", form);
    setPending(false);
    if (!res.ok) {
      setError(res.error.code === "forbidden" ? FORBIDDEN : res.error.message);
      return;
    }
    // Back keeps choices: hand assignments survive for files still unmatched.
    const unmatched = new Set(res.data.files.unmatched.map((f) => f.name));
    const creating = new Set(res.data.rows.filter((r) => r.status !== "skipped").map((r) => r.index));
    setAssignments((a) => Object.fromEntries(Object.entries(a).filter(([name, row]) => unmatched.has(name) && creating.has(row))));
    setPreview(res.data);
    setChip(res.data.counts.create > 0 ? "create" : res.data.counts.linked > 0 ? "linked" : "skipped");
    setStep(3);
  }

  async function confirm() {
    if (!csv || !preview) return;
    setPending(true);
    setError(null);
    const form = baseForm("confirm");
    if (zip) form.append("zip", zip.file);
    form.append("assignments", JSON.stringify(assignments));
    const res = await post<ImportOutcome>(role.id, "confirm", form);
    setPending(false);
    if (!res.ok) {
      const code = res.error.code;
      // A lost answer may have saved; a server `save_failed` already says whether the save was tried.
      setError(code === "forbidden" ? FORBIDDEN : code === "network" ? MAY_HAVE_SAVED : res.error.message);
      return;
    }
    setResult(res.data);
    setStep(4);
  }

  function next() {
    setError(null);
    if (step === 1) {
      if (needsMatching) setStep(2);
      else void runPreview();
    } else if (step === 2) {
      void runPreview();
    }
  }

  function back() {
    setError(null);
    setStep(step === 3 && needsMatching ? 2 : 1);
  }

  return (
    <div className="flex flex-col gap-5" data-testid="import-wizard">
      <ol className="flex flex-wrap gap-x-1 border-b border-border" aria-label="Import steps">
        {STEPS.map((s) => (
          <li
            key={s.n}
            aria-current={s.n === step ? "step" : undefined}
            className={`-mb-px border-b-2 px-3.5 py-2 text-[13px] font-semibold ${
              s.n === step ? "border-brand text-text" : s.n < step ? "border-transparent text-success-text" : "border-transparent text-text-muted"
            }`}
          >
            {s.n} · {s.label}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <StepChooseFile
          role={role}
          csvName={csv?.file.name ?? null}
          rowCount={csv?.parsed.rows.length ?? 0}
          zip={zip}
          csvError={csvError}
          zipError={zipError}
          onCsv={(f) => void chooseCsv(f)}
          onZip={(f) => void chooseZip(f)}
        />
      ) : null}

      {step === 2 ? (
        <StepMatch
          role={role}
          stages={stagesInFile}
          outcomes={outcomesInFile}
          stageChoices={stageChoices}
          outcomeChoices={outcomeChoicesState}
          onStage={(key, value) => setStageChoices((c) => ({ ...c, [key]: value }))}
          onOutcome={(key, value) => setOutcomeChoices((c) => ({ ...c, [key]: value }))}
        />
      ) : null}

      {step === 3 && preview ? (
        <StepReview
          preview={preview}
          chip={chip}
          onChip={setChip}
          assignments={assignments}
          onAssign={(name, row) =>
            setAssignments((a) => {
              const nextAssignments = { ...a };
              if (row === null) delete nextAssignments[name];
              else nextAssignments[name] = row;
              return nextAssignments;
            })
          }
        />
      ) : null}

      {step === 4 && result ? <StepDone result={result} /> : null}

      <div aria-live="polite" className="empty:hidden">
        {error ? (
          <div data-testid="import-error">
            {error === MAY_HAVE_SAVED ? (
              <ErrorBox>
                <span data-testid="import-may-have-saved">
                  {error}{" "}
                  <Link href={`/roles/${role.id}`} className={`${textButton} px-1`} data-testid="import-candidate-list">
                    Go to the candidate list
                  </Link>
                </span>
              </ErrorBox>
            ) : (
              <ErrorBox>{error}</ErrorBox>
            )}
          </div>
        ) : null}
      </div>

      {step < 4 ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link data-cancel href={`/roles/${role.id}`} className={textButton} data-testid="cancel-import">
            Cancel import
          </Link>
          {step > 1 ? (
            <button type="button" className={secondaryButton} onClick={back} disabled={pending}>
              Back
            </button>
          ) : null}
          {step === 3 && preview ? (
            <button
              type="button"
              className={primaryButton}
              onClick={() => void confirm()}
              disabled={pending || preview.counts.create + preview.counts.linked === 0}
              data-testid="confirm-import"
            >
              {pending ? "Importing…" : `Import ${plural(preview.counts.create + preview.counts.linked, "candidate")}`}
            </button>
          ) : (
            <button
              type="button"
              className={primaryButton}
              onClick={next}
              disabled={pending || !csv || (step === 1 && zipError !== null) || (step === 2 && !matchingDone)}
              data-testid="import-next"
            >
              {pending ? "Next…" : "Next"}
            </button>
          )}
        </div>
      ) : null}
      {role.status === "filled" || role.status === "closed" ? (
        <p className="text-sm text-text-muted">
          This role is {roleStatusLabel(role.status)}: rows with no outcome are skipped.
        </p>
      ) : null}
    </div>
  );
}

function FilePicker({
  label,
  hint,
  accept,
  testId,
  onFile,
  chosen,
}: {
  label: string;
  hint: string;
  accept: string;
  testId: string;
  onFile: (file: File | undefined) => void;
  chosen: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    onFile(e.dataTransfer.files[0]);
  };
  return (
    <div
      className={`rounded-(--radius-lg) border-2 border-dashed px-3 py-4 text-center text-sm text-text-muted ${dragging ? "border-brand bg-accent-soft" : "border-border-strong bg-surface-subtle"}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      data-testid={`${testId}-drop`}
    >
      {label}{" "}
      <button type="button" className="font-semibold text-text underline underline-offset-4" onClick={() => input.current?.click()}>
        choose a file
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        data-testid={`${testId}-input`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          onFile(f);
        }}
      />
      <br />
      <span className="text-[13px] font-semibold">{hint}</span>
      {chosen ? <div className="mt-2 text-sm text-text">{chosen}</div> : null}
    </div>
  );
}

function StepChooseFile({
  role,
  csvName,
  rowCount,
  zip,
  csvError,
  zipError,
  onCsv,
  onZip,
}: {
  role: Role;
  csvName: string | null;
  rowCount: number;
  zip: { file: File; entries: ZipEntry[] } | null;
  csvError: string | null;
  zipError: string | null;
  onCsv: (file: File | undefined) => void;
  onZip: (file: File | undefined) => void;
}) {
  const zipFileCount = zip ? zipFiles(zip.entries).length : 0;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="step-choose">
        <h4 className="mb-1">The CSV file</h4>
        <p className="mb-3 text-sm">An export from Assist AI or another tool, for {role.title}.</p>
        <FilePicker
          label="Drop a CSV file here or"
          hint="Nothing is saved until you confirm on the last step."
          accept=".csv,text/csv"
          testId="csv"
          onFile={onCsv}
          chosen={
            csvName ? (
              <span data-testid="csv-chosen">
                <b className="break-all">{csvName}</b> · {plural(rowCount, "row")}
              </span>
            ) : null
          }
        />
        {csvError ? (
          <div className="mt-2" data-testid="csv-error">
            <ErrorBox>{csvError}</ErrorBox>
          </div>
        ) : null}
        <h4 className="mt-5 mb-1">The Drive folder (optional)</h4>
        <p className="mb-3 text-sm">Download the search&apos;s shared folder as a ZIP file. Each file attaches to the candidate its name matches.</p>
        <FilePicker
          label="Drop the ZIP file here or"
          hint={`Up to ${ZIP_LIMIT_LABEL} and ${MAX_ZIP_FILES} files.`}
          accept=".zip,application/zip"
          testId="zip"
          onFile={onZip}
          chosen={
            zip ? (
              <span data-testid="zip-chosen">
                <b className="break-all">{zip.file.name}</b> · {plural(zipFileCount, "file")}{" "}
                <button type="button" className={`${textButton} px-1`} onClick={() => onZip(undefined)}>
                  Remove
                </button>
              </span>
            ) : null
          }
        />
        {zipError ? (
          <div className="mt-2" data-testid="zip-error">
            <ErrorBox>
              {zipError}{" "}
              <button type="button" className={`${textButton} px-1`} onClick={() => onZip(undefined)} data-testid="zip-error-clear">
                Go on without a ZIP
              </button>
            </ErrorBox>
          </div>
        ) : null}
      </div>
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="import-columns">
        <h4 className="mb-1">Import columns</h4>
        <p className="mb-2 text-sm">The file&apos;s first row names its columns. Only name is required.</p>
        <ul className="mb-3 list-disc pl-5 text-sm">
          {IMPORT_COLUMNS.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="mb-3 text-sm text-text-muted">
          Decision dates read as 2025-05-01 or 5/1/2025. Screening sorts Advance, Maybe and Pass become the ratings Strong, Maybe and Not a fit.
        </p>
        <button type="button" className={secondaryButton} onClick={downloadColumns} data-testid="download-columns">
          Download the import columns
        </button>
      </div>
    </div>
  );
}

function StepMatch({
  role,
  stages,
  outcomes,
  stageChoices,
  outcomeChoices: chosenOutcomes,
  onStage,
  onOutcome,
}: {
  role: Role;
  stages: DistinctValue[];
  outcomes: DistinctValue[];
  stageChoices: Record<string, string>;
  outcomeChoices: Record<string, OutcomeChoice | "">;
  onStage: (key: string, value: string) => void;
  onOutcome: (key: string, value: OutcomeChoice | "") => void;
}) {
  const th = "bg-surface-subtle px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap text-text-muted";
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {stages.length > 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="match-stages">
          <h4 className="mb-1">Match stages</h4>
          <p className="mb-2 text-sm">
            The file uses {plural(stages.length, "stage name")}. Choose the stage in this role for each one.
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>In the file</th>
                <th scope="col" className={th}>Rows</th>
                <th scope="col" className={th}>Stage in this role</th>
              </tr>
            </thead>
            <tbody>
              {stages.map((s) => (
                <tr key={s.key} className="border-b border-border last:border-b-0" data-testid="stage-match-row">
                  <td className="px-3 py-2">{s.label || "(no stage)"}</td>
                  <td className="px-3 py-2 tabular-nums">{s.count}</td>
                  <td className="px-3 py-2">
                    <select
                      className={inputClass}
                      value={stageChoices[s.key] ?? ""}
                      aria-label={`Stage in this role for ${s.label ? `“${s.label}”` : "rows with no stage"}`}
                      onChange={(e) => onStage(s.key, e.target.value)}
                    >
                      <option value="">Choose…</option>
                      {role.stages.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.name}
                        </option>
                      ))}
                      <option value={SKIP_STAGE}>Don&apos;t import these rows</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {outcomes.length > 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="match-outcomes">
          <h4 className="mb-1">Match outcomes</h4>
          <p className="mb-2 text-sm">Choose what each outcome in the file means here.</p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>In the file</th>
                <th scope="col" className={th}>Rows</th>
                <th scope="col" className={th}>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {outcomes.map((o) => (
                <tr key={o.key} className="border-b border-border last:border-b-0" data-testid="outcome-match-row">
                  <td className="px-3 py-2">{o.label}</td>
                  <td className="px-3 py-2 tabular-nums">{o.count}</td>
                  <td className="px-3 py-2">
                    <select
                      className={inputClass}
                      value={chosenOutcomes[o.key] ?? ""}
                      aria-label={`Outcome for “${o.label}”`}
                      onChange={(e) => onOutcome(o.key, e.target.value as OutcomeChoice | "")}
                    >
                      <option value="">Choose…</option>
                      {outcomeChoices.map((c) => (
                        <option key={c} value={c}>
                          {OUTCOME_OPTION[c]}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

const CHIPS: { key: Chip; label: string }[] = [
  { key: "create", label: "Will create" },
  { key: "linked", label: "Linked to an existing person" },
  { key: "skipped", label: "Skipped" },
];

function StepReview({
  preview,
  chip,
  onChip,
  assignments,
  onAssign,
}: {
  preview: ImportPreview;
  chip: Chip;
  onChip: (chip: Chip) => void;
  assignments: Record<string, number>;
  onAssign: (fileName: string, rowIndex: number | null) => void;
}) {
  const rows = preview.rows.filter((r) => (chip === "create" ? r.status === "create" : chip === "linked" ? r.status === "linked" : r.status === "skipped"));
  const creating = preview.rows.filter((r) => r.status !== "skipped");
  const byIndex = new Map(preview.rows.map((r) => [r.index, r]));
  const { files } = preview;
  const hasFiles = files.matched.length + files.unmatched.length + files.skipped.length > 0;
  const th = "bg-surface-subtle px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap text-text-muted";
  const td = "px-3 py-2.5 align-top";

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="review-rows">
        <h4 className="mb-1">Review · nothing saved yet</h4>
        <div className="my-3 flex flex-wrap gap-1.5" role="group" aria-label="Rows">
          {CHIPS.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={c.key === chip}
              onClick={() => onChip(c.key)}
              className={`min-h-[30px] rounded-full border px-3 py-1 text-[13px] font-semibold max-[759px]:min-h-11 ${
                c.key === chip ? "border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"
              }`}
              data-testid={`chip-${c.key}`}
            >
              {c.label}
              <b className="ml-1 font-bold tabular-nums">{preview.counts[c.key]}</b>
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={th}>Row</th>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Email address</th>
                <th scope="col" className={th}>Stage</th>
                <th scope="col" className={th}>Outcome</th>
                <th scope="col" className={th}>Rating</th>
                <th scope="col" className={th}>Decision date</th>
                <th scope="col" className={th}>Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <ReviewRow key={r.index} row={r} />
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? <p className="px-3 py-4 text-sm text-text-muted">No rows here.</p> : null}
        </div>
      </div>

      {hasFiles ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="review-files">
          <h4 className="mb-1">Files from the ZIP</h4>
          <p className="mb-3 text-sm">
            {plural(files.matched.length, "file")} matched · {files.unmatched.length} to assign or leave out · {files.skipped.length} skipped
          </p>
          {files.unmatched.length > 0 ? (
            <>
              <h3 className="mt-2 mb-1 text-base">Not matched</h3>
              <p className="mb-2 text-sm text-text-muted">
                These names match no candidate, or more than one. Choose who each belongs to, or leave it out.
              </p>
              <table className="w-full text-left text-sm" data-testid="unmatched-files">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={th}>File</th>
                    <th scope="col" className={th}>Size</th>
                    <th scope="col" className={th}>Attach to</th>
                  </tr>
                </thead>
                <tbody>
                  {files.unmatched.map((f) => {
                    const first = f.rowIndexes.map((i) => byIndex.get(i)!).filter(Boolean);
                    const rest = creating.filter((r) => !f.rowIndexes.includes(r.index));
                    const value = assignments[f.name];
                    return (
                      <tr key={f.name} className="border-b border-border last:border-b-0" data-testid="unmatched-file">
                        <td className={`${td} break-all`}>{f.name}</td>
                        <td className={`${td} tabular-nums`}>{formatFileSize(f.size)}</td>
                        <td className={td}>
                          <select
                            className={inputClass}
                            value={value === undefined ? "" : String(value)}
                            aria-label={`Attach ${f.name} to`}
                            onChange={(e) => onAssign(f.name, e.target.value === "" ? null : Number(e.target.value))}
                          >
                            <option value="">Leave out</option>
                            {first.length > 0 ? (
                              <optgroup label="Names that match">
                                {first.map((r) => (
                                  <option key={r.index} value={r.index}>
                                    {r.name} (row {r.line})
                                  </option>
                                ))}
                              </optgroup>
                            ) : null}
                            <optgroup label={first.length > 0 ? "Other candidates" : "Candidates in this import"}>
                              {rest.map((r) => (
                                <option key={r.index} value={r.index}>
                                  {r.name} (row {r.line})
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          ) : null}
          {files.matched.length > 0 ? (
            <>
              <h3 className="mt-4 mb-1 text-base">Matched</h3>
              <table className="w-full text-left text-sm" data-testid="matched-files">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={th}>File</th>
                    <th scope="col" className={th}>Size</th>
                    <th scope="col" className={th}>Candidate</th>
                  </tr>
                </thead>
                <tbody>
                  {files.matched.map((f) => (
                    <tr key={f.name} className="border-b border-border last:border-b-0" data-testid="matched-file">
                      <td className={`${td} break-all`}>{f.name}</td>
                      <td className={`${td} tabular-nums`}>{formatFileSize(f.size)}</td>
                      <td className={td}>{byIndex.get(f.rowIndex)?.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {files.skipped.length > 0 ? (
            <>
              <h3 className="mt-4 mb-1 text-base">Skipped</h3>
              <table className="w-full text-left text-sm" data-testid="skipped-files">
                <tbody>
                  {files.skipped.map((f, i) => (
                    <tr key={`${f.name}-${i}`} className="border-b border-border last:border-b-0" data-testid="skipped-file">
                      <td className={`${td} break-all`}>{f.name}</td>
                      <td className={td}>Skipped: {f.cause}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ReviewRow({ row }: { row: PreviewRow }) {
  const td = "px-3 py-2.5 align-top";
  return (
    <tr className="border-b border-border last:border-b-0" data-testid="review-row">
      <td className={`${td} tabular-nums`}>{row.line}</td>
      <td className={td}>{row.name || <span className="text-text-muted">(no name)</span>}</td>
      <td className={`${td} break-all`}>{row.email ?? "—"}</td>
      <td className={td}>{row.stage?.name ?? "—"}</td>
      <td className={td}>{row.outcome ? <OutcomeBadge outcome={row.outcome} /> : "—"}</td>
      <td className={td} data-testid="review-rating">
        <RatingBadge rating={row.rating} />
      </td>
      <td className={`${td} tabular-nums`} data-testid="review-date">
        {row.outcome ? (row.decisionDate ? showDay(row.decisionDate) : "Import day") : "—"}
      </td>
      <td className={td} data-testid="review-note">
        {row.status === "skipped" ? (
          <span className={chipClass("danger")}>Skipped: {row.cause}</span>
        ) : row.linkedPerson ? (
          <>
            <span className={chipClass("info")}>
              Same person
            </span>{" "}
            {row.linkedPerson.otherRoles.length > 0 ? (
              <span className="text-text-muted">also in {row.linkedPerson.otherRoles.join(", ")}</span>
            ) : null}
          </>
        ) : null}
      </td>
    </tr>
  );
}

function StepDone({ result }: { result: ImportOutcome }) {
  const { files } = result;
  const anyFiles = files.attached + files.skipped.length + files.leftOut > 0;
  return (
    <div
      role="status"
      className="rounded-(--radius-lg) border border-success-text/25 border-l-4 border-l-success-text bg-success-bg px-4 py-3 text-sm text-text"
      data-testid="import-done"
    >
      <p>
        <b>
          {plural(result.imported, "candidate")} imported into {result.roleTitle}
        </b>
        , marked Imported. {plural(result.skippedRows, "row")} skipped.
      </p>
      {anyFiles ? (
        <p className="mt-1" data-testid="import-done-files">
          {plural(files.attached, "file")} attached · {files.skipped.length} skipped · {files.leftOut} left out
        </p>
      ) : null}
      {files.skipped.length > 0 ? (
        <ul className="mt-1 list-disc pl-5 text-sm" data-testid="import-done-skipped">
          {files.skipped.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <b className="break-all">{f.name}</b>: {f.cause}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2">
        <Link href={`/roles/${result.roleId}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4" data-testid="see-imported">
          See imported candidates
        </Link>
      </p>
    </div>
  );
}

