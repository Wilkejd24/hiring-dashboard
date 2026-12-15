import * as z from "zod";
import { zipStream } from "@/src/core/zip-stream";
import { candidateRecordTx, candidateZipEntries, candidateZipName, type CandidateRecord, type OpenStoredFile } from "@/src/records/candidate-export";
import { getFileStore } from "@/src/platform/files";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * Exports (stories 6.8, 6.9, E06-REQ-16..21, INV-7). The whole record is read
 * and the `record.exported` event written in one transaction through
 * `withAccess`; the stored files are then streamed into the ZIP one at a
 * time, after the commit, so no transaction waits on a slow download.
 * Audit details hold the scope, ids and counts only (AD-4).
 */

export type ExportResult =
  | { ok: true; fileName: string; body: ReadableStream<Uint8Array> }
  | { ok: false; status: 403 | 404; message: string };

export const EXPORT_REFUSED = "Only the hiring manager can export records.";
export const EXPORT_NOT_FOUND = "This candidate isn't available.";

/** Opens stored files from the file store; null when an object is missing. */
export function storedFileOpener(): OpenStoredFile {
  const store = getFileStore();
  return async (key) => (await store.get(key))?.body ?? null;
}

/**
 * E06-REQ-16, 17, 19..21: one candidate's ZIP. `record.manage` (hiring
 * manager, admin); others are refused and recorded before the id is read.
 * An unknown person is not found, with no event.
 */
export async function exportCandidate(actor: Actor | null, personId: string, now: Date = new Date()): Promise<ExportResult> {
  const validId = z.uuid().safeParse(personId).success;
  // A malformed id is never written to the audit log (ids only, AD-4).
  const request = { permission: "record.manage" as const, action: "record.exported", record: { type: "person", id: validId ? personId : null } };
  let allowed: UserActor;
  try {
    allowed = await assertAccess(actor, request);
  } catch (error) {
    if (isAccessRefused(error)) return { ok: false, status: 403, message: EXPORT_REFUSED };
    throw error;
  }
  if (!validId) return { ok: false, status: 404, message: EXPORT_NOT_FOUND };

  let record: CandidateRecord | null;
  try {
    record = await withAccess<CandidateRecord | null>(
      actor,
      {
        ...request,
        details: (r) => ({ scope: "candidate", personId: r.personId, applicationCount: r.applicationCount, documentCount: r.documentCount }),
      },
      (tx) => candidateRecordTx(tx, personId),
    );
  } catch (error) {
    if (isAccessRefused(error)) return { ok: false, status: 403, message: EXPORT_REFUSED };
    throw error;
  }
  if (!record) return { ok: false, status: 404, message: EXPORT_NOT_FOUND };

  const open = storedFileOpener();
  const meta = { exportedAt: now, exportedBy: { id: allowed.userId, name: allowed.name } };
  return { ok: true, fileName: candidateZipName(record.personId, now), body: zipStream(candidateZipEntries(record, meta, open), now) };
}
