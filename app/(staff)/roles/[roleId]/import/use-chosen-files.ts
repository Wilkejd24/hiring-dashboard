/** Reads and checks the CSV and ZIP the person chooses, and holds what was read with its stage and outcome choices. */
import { useState } from "react";
import { distinctValues, namesOutcomes, namesStages, preselectOutcome, preselectStage, type OutcomeChoice } from "@/data/core/import-values";
import { MAX_CSV_BYTES, notCsvMessage, readImportCsv, type ImportFile } from "@/data/core/import-format";
import { zipLimitProblem, type ZipEntry } from "@/data/core/import-zip-rules";
import { listZip } from "@/data/core/import-zip";
import type { Role } from "./import-types";

export function useChosenFiles({
  role,
  clearPreview,
  clearAssignments,
}: {
  role: Role;
  clearPreview: () => void;
  clearAssignments: () => void;
}) {
  const [csv, setCsv] = useState<{ file: File; text: string; parsed: ImportFile } | null>(null);
  const [zip, setZip] = useState<{ file: File; entries: ZipEntry[] } | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [stageChoices, setStageChoices] = useState<Record<string, string>>({});
  const [outcomeChoicesState, setOutcomeChoices] = useState<Record<string, OutcomeChoice | "">>({});

  async function chooseCsv(chosen: File | undefined) {
    setCsvError(null);
    setZipError(null);
    clearPreview();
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
    clearAssignments();
    setCsv({ file: chosen, text, parsed: read.file });
  }

  async function chooseZip(chosen: File | undefined) {
    setZipError(null);
    clearPreview();
    clearAssignments();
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

  return { csv, zip, csvError, zipError, stageChoices, setStageChoices, outcomeChoicesState, setOutcomeChoices, chooseCsv, chooseZip };
}
