/** Step 1 of the import: choose the CSV file and, if wanted, the Drive folder ZIP. */
import { IMPORT_COLUMNS, IMPORT_COLUMNS_CSV } from "@/data/core/import-format";
import { MAX_ZIP_FILES, ZIP_LIMIT_LABEL, zipFiles, type ZipEntry } from "@/data/core/import-zip-rules";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton, textButton } from "@/components/controls/styles";
import { FilePicker } from "./file-picker";
import type { Role } from "./import-types";
import { plural } from "./plural";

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

export function StepChooseFile({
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
