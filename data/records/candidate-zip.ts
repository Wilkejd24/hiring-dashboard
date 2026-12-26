// The files inside a candidate's export ZIP (README, documents, record.json) and the ZIP's name.

import { type ZipInput } from "@/data/core/zip-stream";
import { RETENTION_PERIOD_LABEL } from "@/data/hiring/retention";
import type { CandidateRecord } from "./candidate-export";

/** Who exported, and when (README and record.json). */
export type ExportMeta = { exportedAt: Date; exportedBy: { id: string; name: string } };

/** Opens a stored file's bytes, or null when the file store has no such object. */
export type OpenStoredFile = (storageKey: string) => Promise<ReadableStream<Uint8Array> | null>;

export function candidateReadme(record: CandidateRecord, meta: ExportMeta): string {
  return [
    "Candidate record export — hiring dashboard",
    "",
    "This ZIP holds one candidate's complete record as it stood when it was exported:",
    "  record.json  the candidate, every application (all roles) with its history, notes,",
    "               writeup, committee feedback, votes, messages, logged contacts, steps,",
    "               form answers, assessment results, safeguard checks, share links,",
    "               legal holds and documents.",
    "               Dates are ISO 8601 in UTC.",
    "  documents/   every document of the candidate, removed ones included, under",
    "               <document id>-<original file name>, exactly as uploaded.",
    "",
    `Exported: ${meta.exportedAt.toISOString()}`,
    `Exported by: ${meta.exportedBy.name}`,
    `Candidate id: ${record.personId}`,
    `Applications: ${record.applicationCount}`,
    `Documents: ${record.documentCount}`,
    "",
    `Retention: the hiring dashboard keeps applicant records for ${RETENTION_PERIOD_LABEL} after the`,
    "role's decision, then purges them unless a legal hold covers them. This copy is outside",
    "the dashboard: it is not purged with the record. Keep it private, and delete it when the",
    "church no longer needs it.",
    "",
  ].join("\n");
}

/**
 * The ZIP entries of one candidate under `prefix` (empty for the single
 * export, `candidates/<id>/` in the whole-system export): README.txt, each
 * document's bytes one at a time, then record.json (last, so a missing stored
 * file is flagged `fileMissing`).
 */
export async function* candidateZipEntries(record: CandidateRecord, meta: ExportMeta, open: OpenStoredFile, prefix = ""): AsyncGenerator<ZipInput> {
  yield { name: `${prefix}README.txt`, text: candidateReadme(record, meta) };
  for (const file of record.files) {
    const body = await open(file.storageKey);
    if (!body) {
      file.entry.file = null;
      file.entry.fileMissing = true;
      continue;
    }
    file.entry.fileMissing = false;
    yield { name: `${prefix}${file.path}`, bytes: async () => body };
  }
  const json = {
    format: "hiring-dashboard/candidate-record",
    formatVersion: 1,
    exportedAt: meta.exportedAt.toISOString(),
    exportedBy: meta.exportedBy,
    ...record.data,
  };
  yield { name: `${prefix}record.json`, text: `${JSON.stringify(json, null, 2)}\n` };
}

/** `candidate-<last 8 of the id>-<YYYY-MM-DD>.zip` (UTC date). */
export function candidateZipName(personId: string, at: Date): string {
  return `candidate-${personId.replace(/-/g, "").slice(-8)}-${at.toISOString().slice(0, 10)}.zip`;
}
