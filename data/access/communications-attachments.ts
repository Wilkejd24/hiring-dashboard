import { opensInPlace } from "@/data/communications/attachment-kinds";
import type { AttachmentInput } from "@/data/communications/attachment-model";
import { dropAttachmentsTx, listAttachments, onRequest, readAttachment } from "@/data/communications/attachments";
import { lockRequestTx, readRequest, type RequestRow } from "@/data/communications/request-queries";
import { readAnswers } from "@/data/communications/request";
import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { VIEW } from "./communications-rules";
import { saveAttachmentsTx } from "./attachment-save";
import { deleteAttachmentFiles } from "./attachment-uploads";
import { change, REQUEST_GONE } from "./communications-requests";
import { Refusal } from "./communications";
import { withAccess, type Actor } from "./index";
import { viewerOfTx } from "./request-viewer";
import { isId } from "@/data/core/ids";

/**
 * Story 22.13: a request's attachments. Opening them follows who may see the request; adding is for the asker and
 * whoever handles requests; removing for whoever added it and whoever handles requests; nothing changes after "not this
 * time". Someone else's request, and its files, answer as if they were not there. Events hold ids and counts only.
 */

/** Everyone has it; what they may see is checked inside. */
const OWN_JOB = "communications.own_job";
const CLOSED_REQUEST = "This one was answered with “not this time”, so its attachments stay as they are.";

const gone = () => new Refusal("not_found", REQUEST_GONE);

/** From the request's page. The request's stamp stays, so whoever is half way through answering keeps what they wrote. */
export async function addAttachments(actor: Actor | null, requestId: string, items: AttachmentInput[]) {
  let dropped: string[] = [];
  const result = await change(actor, VIEW, "communication_request.attachments_added", async (tx, a) => {
    const row = isId(requestId) ? await lockRequestTx(tx, requestId) : null;
    const viewer = row ? await viewerOfTx(tx, a, row) : null;
    if (!row || !viewer || (!viewer.mine && !viewer.canManage)) throw gone();
    if (row.state === "declined") throw new Refusal("conflict", CLOSED_REQUEST);
    const { needs } = readAnswers(row.answers, row.onDate);
    if (!needs.includes("print") && items?.some((i) => i?.spot === "print")) throw new Refusal("conflict", "This request doesn’t ask for printing. Reload the page.");
    const design =
      needs.includes("design") ||
      viewer.jobs.some((j) => j.kind === "design") ||
      (await listAttachments(tx, [row.id])).some((r) => r.spot === "inspiration");
    // Where there is no design, inspiration is refused; what is there is never dropped from here.
    if (!design && items?.some((i) => i?.spot === "inspiration")) throw new Refusal("conflict", "This request doesn’t ask for design. Reload the page.");
    dropped = await saveAttachmentsTx(tx, a, row.id, { items, removed: [] }, { design: true, print: true, notes: false });
    return row.id;
  });
  if (result.ok) await deleteAttachmentFiles(dropped);
  return result;
}

export async function removeAttachment(actor: Actor | null, id: string) {
  let dropped: string[] = [];
  const result = await change(actor, VIEW, "communication_request.attachment_removed", async (tx, a) => {
    const found = isId(id) ? await readAttachment(tx, id) : null;
    const row = found?.requestId ? await lockRequestTx(tx, found.requestId) : null;
    const viewer = row ? await viewerOfTx(tx, a, row) : null;
    if (!found || !row || !viewer || !(viewer.canManage || (viewer.mine && found.addedBy === a.userId))) throw new Refusal("not_found", "This isn’t there any more.");
    if (row.state === "declined") throw new Refusal("conflict", CLOSED_REQUEST);
    if (found.spot === "print" && (await isLastPrintFileTx(tx, row, id))) throw new Refusal("conflict", "This is the only file to print. Add the new one first, then remove this one.");
    dropped = await dropAttachmentsTx(tx, onRequest(row.id, [id]));
    return row.id;
  });
  if (result.ok) await deleteAttachmentFiles(dropped);
  return result;
}

/** A new request for printing keeps a file to print unless Communications has it (story 22.16). */
async function isLastPrintFileTx(tx: Tx, row: RequestRow, id: string) {
  const { form, needs, text } = readAnswers(row.answers, row.onDate);
  if (form !== 2 || !needs.includes("print") || text.printHas === "yes") return false;
  return !(await listAttachments(tx, [row.id])).some((r) => r.spot === "print" && r.id !== id);
}

export type OpenedAttachment = { body: ReadableStream<Uint8Array>; size: number; mediaType: string; name: string; inPlace: boolean };

/** One stored file, or its small picture, for someone who may see it; null otherwise. */
export async function openAttachment(actor: Actor | null, id: string, small: boolean): Promise<OpenedAttachment | null> {
  if (!isId(id)) return null;
  const found = await withAccess(
    actor,
    { permission: OWN_JOB, action: "communication_attachment.viewed", record: { type: "communication_attachment", id } },
    async (tx, a) => {
      const file = await readAttachment(tx, id);
      if (!file?.storageKey) return null;
      // Not sent yet: it is nobody's but the person's who added it.
      if (!file.requestId) return file.addedBy === a.userId && can(a, VIEW) ? file : null;
      const row = await readRequest(tx, file.requestId);
      const viewer = row ? await viewerOfTx(tx, a, row) : null;
      // The file to print has its own rule: a job on the request is not enough.
      return viewer && (file.spot !== "print" || viewer.printFile) ? file : null;
    },
  );
  const key = small ? found?.thumbnailKey : found?.storageKey;
  if (!found || !key) return null;
  const stored = await getFileStore().get(key);
  if (!stored) return null;
  const mediaType = small ? "image/jpeg" : found.mediaType!;
  return { body: stored.body, size: stored.size, mediaType, name: found.name, inPlace: opensInPlace(mediaType) };
}

export type RequestFiles = { what: string; files: { name: string; storageKey: string; mediaType: string }[] };

/** Every stored file for the design, for "Download all": not the one to print. Links are not files. */
export async function listRequestFiles(actor: Actor | null, requestId: string): Promise<RequestFiles | null> {
  if (!isId(requestId)) return null;
  return withAccess<RequestFiles | null>(
    actor,
    { permission: OWN_JOB, action: "communication_request.files_downloaded", record: { type: "communication_request", id: requestId }, details: (r) => ({ count: r.files.length }) },
    async (tx, a) => {
      const row = await readRequest(tx, requestId);
      if (!row || !(await viewerOfTx(tx, a, row))) return null;
      const rows = await listAttachments(tx, [row.id]);
      const files = rows.flatMap((r) => (r.storageKey && r.spot !== "print" ? [{ name: r.name, storageKey: r.storageKey, mediaType: r.mediaType! }] : []));
      return files.length > 0 ? { what: row.what, files } : null;
    },
  );
}
