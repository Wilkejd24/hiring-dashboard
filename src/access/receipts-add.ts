import { and, asc, count, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { storageDeletedTx, storageDeleteFailedTx } from "@/src/hiring/storage-deletions";
import { storageDeletion } from "@/src/hiring/schema";
import { can } from "@/src/identity/permissions";
import { AI_DRAFT_MODEL } from "@/src/platform/ai"; import { AiReceiptError, getAiReceiptService, type ReceiptInputFile } from "@/src/platform/ai-receipt-reading";
import { getDb, type Tx } from "@/src/platform/db";
import { getFileStore } from "@/src/platform/files";
import { listAccounts, listChartYears, type Account } from "@/src/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/src/receipts/chart-year";
import { closeIfEmptyTx, lockHandInOfTx, notesFor, putBackTx } from "@/src/receipts/hand-in";
import { sniffReceiptFile, type ReceiptMediaType } from "@/src/receipts/file-kind";
import { readSavedFilters, savedFilterSchema, SAVED_FILTER_NAME_MAX, SAVED_FILTERS_MAX, type SavedFilter } from "@/src/receipts/list-filters";
import { isDate } from "@/src/receipts/mileage";
import {
  PAYMENT_MAX,
  printKeyOf,
  PURPOSE_MAX,
  RECEIPT_FILE_MAX_BYTES,
  RECEIPT_MAX_FILES,
  RECEIPT_PRINT_MAX_BYTES,
  RECEIPT_READABLE_MAX_BYTES,
  RECEIPT_READ_PDF_BYTES,
  RECEIPT_READ_PDF_PAGES,
  RECEIPT_READS_PER_DAY,
  RECEIPT_THUMBNAIL_MAX_BYTES,
  RECEIPT_TOO_LARGE,
  RECEIPT_WRONG_TYPE,
  SPLIT_MAX,
  VENDOR_MAX,
  type PaidBy,
  type ReadingState,
  type ReceiptState,
} from "@/src/receipts/model";
import { centsToInput, formatCents, parseCents } from "@/src/receipts/money";
import { cents, draftFromReading, type Confidence, type ReadingFlags } from "@/src/receipts/reading";
import { receipt, receiptAccount, receiptAccountChoice, receiptFile, receiptHandInItem, receiptLineItem, receiptPerson, receiptReading, receiptSplit } from "@/src/receipts/schema";
import { readReceiptSettings } from "@/src/receipts/settings";
import type { Choice, Use } from "@/src/receipts/suggest";
import { normalizeVendor } from "@/src/receipts/vendor";
import { assertAccess, withAccess, type Actor, type UserActor } from "./index";
import { financeInUseTx } from "./receipts-finance";

/**
 * Adding, reading, checking, listing and deleting one's own receipts (story 21.2). Everything here is reached with
 * `receipts.use` and is the signed-in person's own: the owner comes from the actor, never from the request, and a
 * module closed to the person answers as if there were nothing. Events and logs hold ids and counts only: no vendor,
 * amount, card digits or file name. Finance's way to a handed-in receipt's files comes with story 21.4.
 */

const isId = (id: string) => z.uuid().safeParse(id).success;

/** `run` for an actor the module is open to; null (nothing found, no event) otherwise. */
function own<T>(actor: Actor | null, action: string, id: string | null, run: (tx: Tx, actor: UserActor) => Promise<T | null>, details?: (result: T) => Record<string, unknown>) {
  return withAccess<T | null>(
    actor,
    {
      permission: "receipts.use",
      action,
      // A change the module's own rules turned down is not recorded as done.
      allowedAction: (r) => {
        const done = r as { ok?: boolean; as?: string };
        return done.ok === false ? `${action}_refused` : (done.as ?? action);
      },
      record: { type: "receipt", id },
      details: (r) => (details ? details(r as T) : {}),
    },
    async (tx, a) => (can(a, "receipts.use") ? run(tx, a) : null),
  );
}

async function ownReceiptTx(tx: Tx, actor: UserActor, id: string, lock = false) {
  if (!isId(id)) return null;
  const query = tx.select().from(receipt).where(and(eq(receipt.id, id), eq(receipt.ownerId, actor.userId)));
  const [row] = await (lock ? query.for("update") : query);
  return row ?? null;
}

/**
 * Story 21.12: one's own receipt, locked, and the hand-in holding it if one does. A handed-in receipt may be corrected,
 * deleted or put back only while Finance is not in use; with Finance in use `locked` says it stays as it is.
 */
async function changeableTx(tx: Tx, actor: UserActor, id: string) {
  if (!isId(id)) return null;
  const handInId = await lockHandInOfTx(tx, actor.userId, "receipt", id);
  const row = await ownReceiptTx(tx, actor, id, true);
  if (!row) return null;
  const handedIn = row.state !== "to_hand_in";
  return { row, handInId, handedIn, locked: handedIn && (await financeInUseTx(tx)) };
}

/** A church card receipt that is finished is "done", one's own money "paid back". */
const stateFor = (state: ReceiptState, paidBy: PaidBy): ReceiptState => (state === "paid_back" || state === "done" ? (paidBy === "own" ? "paid_back" : "done") : state);

/** For the log: which hand-in the change reached into. */
const handInDetails = (r: unknown) => {
  const id = (r as { handInId?: string | null }).handInId;
  return id ? { handInId: id } : {};
};

// --- Lists --------------------------------------------------------------------

export type { Account };

export type ReceiptListRow = {
  id: string;
  vendor: string;
  date: string | null;
  totalCents: number | null;
  state: ReceiptState;
  draft: boolean;
  paidBy: PaidBy;
  reading: ReadingState;
  purpose: string;
  /** What it was paid with, as read or typed: the search looks here too. */
  paymentMethod: string | null;
  /** The church day it was handed in, if it is. */
  handedInDay: string | null;
  /** The note finance sent it back with, if it was. */
  sentBackNote: string | null;
  /** The first picture of a receipt still to be checked, when it has a small one. */
  thumbFileId: string | null;
  accounts: { number: string; name: string }[];
};

export async function listReceiptRows(actor: Actor | null): Promise<ReceiptListRow[] | null> {
  return own(
    actor,
    "receipt.listed",
    null,
    async (tx, a) => {
      const rows = await tx.select().from(receipt).where(eq(receipt.ownerId, a.userId)).orderBy(sql`${receipt.date} desc nulls first`, desc(receipt.createdAt));
      const ids = rows.map((r) => r.id);
      const splits = ids.length
        ? await tx
            .select({ receiptId: receiptSplit.receiptId, number: receiptAccount.number, name: receiptAccount.name })
            .from(receiptSplit)
            .innerJoin(receiptAccount, eq(receiptAccount.id, receiptSplit.accountId))
            .where(inArray(receiptSplit.receiptId, ids))
            .orderBy(asc(receiptSplit.position))
        : [];
      const drafts = rows.filter((r) => r.draft).map((r) => r.id);
      const thumbs = drafts.length
        ? await tx
            .select({ receiptId: receiptFile.receiptId, id: receiptFile.id })
            .from(receiptFile)
            .where(and(inArray(receiptFile.receiptId, drafts), sql`${receiptFile.thumbnailKey} is not null`))
            .orderBy(asc(receiptFile.position))
        : [];
      const notes = await notesFor(tx, a.userId);
      return rows.map((r) => ({
        purpose: r.purpose,
        paymentMethod: r.paymentMethod,
        handedInDay: r.handedInAt ? churchDate(r.handedInAt) : null,
        sentBackNote: notes.get(r.id) ?? null,
        thumbFileId: thumbs.find((t) => t.receiptId === r.id)?.id ?? null,
        id: r.id,
        vendor: r.vendor,
        date: r.date,
        totalCents: r.totalCents,
        state: r.state,
        draft: r.draft,
        paidBy: r.paidBy,
        reading: r.readingState,
        accounts: splits.filter((s) => s.receiptId === r.id).map((s) => ({ number: s.number, name: s.name })),
      }));
    },
    (rows) => ({ count: rows.length }),
  );
}

// --- One receipt --------------------------------------------------------------

export type ReceiptViewFile = { id: string; kind: "image" | "pdf"; mediaType: string; hasReadable: boolean; pages: number | null };

export type ReceiptView = {
  id: string;
  vendor: string;
  date: string | null;
  totalCents: number | null;
  taxCents: number | null;
  tipCents: number | null;
  paymentMethod: string | null;
  cardLast4: string | null;
  purpose: string;
  paidBy: PaidBy;
  state: ReceiptState;
  handedInDay: string | null;
  sentBackNote: string | null;
  draft: boolean;
  reading: ReadingState;
  /** Story 21.12: whether automatic reading is on, so a saved receipt can be read again. */
  canRead: boolean;
  /** Changes whenever a reading or a save changed the row, so the page knows to take new values. */
  stamp: string;
  confidence: Partial<Record<string, Confidence>>;
  totalsDifferenceCents: number | null;
  files: ReceiptViewFile[];
  splits: { accountId: string | null; amountCents: number | null }[];
  lines: { description: string; quantity: number | null; amountCents: number | null }[];
  /** Every chart year, so the page can follow the date without asking again. */
  years: number[];
  accounts: Account[];
  history: Choice[];
  usage: Use[];
  modelNumbers: string[];
  /** Another of this person's receipts with the same file, or the same vendor, date and total. */
  sameFile: { id: string; vendor: string; date: string | null } | null;
  sameReceipt: { id: string; date: string | null } | null;
};

async function chartsTx(tx: Tx) {
  const years = (await listChartYears(tx)).map((y) => y.year);
  const accounts: Account[] = [];
  for (const year of years) accounts.push(...(await listAccounts(tx, year)));
  return { years, accounts };
}

export async function getReceiptView(actor: Actor | null, id: string): Promise<ReceiptView | null> {
  return own(actor, "receipt.viewed", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id);
    if (!row) return null;
    const files = await tx.select().from(receiptFile).where(eq(receiptFile.receiptId, id)).orderBy(asc(receiptFile.position), asc(receiptFile.createdAt));
    const splits = await tx
      .select({ accountId: receiptSplit.accountId, amountCents: receiptSplit.amountCents })
      .from(receiptSplit)
      .where(eq(receiptSplit.receiptId, id))
      .orderBy(asc(receiptSplit.position));
    const lines = await tx
      .select({ description: receiptLineItem.description, quantity: receiptLineItem.quantity, amountCents: receiptLineItem.amountCents })
      .from(receiptLineItem)
      .where(eq(receiptLineItem.receiptId, id))
      .orderBy(asc(receiptLineItem.position));
    const charts = await chartsTx(tx);

    // This person's own past choices, by account number so they carry across years.
    const choices = await tx
      .select({
        vendor: receiptAccountChoice.vendorNormalized,
        vendorName: receipt.vendor,
        number: receiptAccount.number,
        at: receiptAccountChoice.createdAt,
        suggested: receiptAccountChoice.suggestedAccountId,
        chosen: receiptAccountChoice.chosenAccountId,
        receiptId: receiptAccountChoice.receiptId,
      })
      .from(receiptAccountChoice)
      .innerJoin(receiptAccount, eq(receiptAccount.id, receiptAccountChoice.chosenAccountId))
      .leftJoin(receipt, eq(receipt.id, receiptAccountChoice.receiptId))
      .where(eq(receiptAccountChoice.ownerId, a.userId))
      .orderBy(desc(receiptAccountChoice.createdAt))
      .limit(500);
    const past = choices.filter((c) => c.receiptId !== id);

    const shas = files.map((f) => f.sha256);
    const [sameFile] = shas.length
      ? await tx
          .select({ id: receipt.id, vendor: receipt.vendor, date: receipt.date })
          .from(receiptFile)
          .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
          .where(and(eq(receipt.ownerId, a.userId), ne(receipt.id, id), inArray(receiptFile.sha256, shas)))
          .orderBy(asc(receipt.createdAt))
          .limit(1)
      : [];
    const [sameReceipt] =
      row.vendorNormalized && row.date && row.totalCents !== null
        ? await tx
            .select({ id: receipt.id, date: receipt.date })
            .from(receipt)
            .where(
              and(eq(receipt.ownerId, a.userId), ne(receipt.id, id), eq(receipt.draft, false), eq(receipt.vendorNormalized, row.vendorNormalized), eq(receipt.date, row.date), eq(receipt.totalCents, row.totalCents)),
            )
            .limit(1)
        : [];
    const flags = (row.flags?.[0] ?? null) as ReadingFlags | null;
    return {
      id: row.id,
      vendor: row.vendor,
      date: row.date,
      totalCents: row.totalCents,
      taxCents: row.taxCents,
      tipCents: row.tipCents,
      paymentMethod: row.paymentMethod,
      cardLast4: row.cardLast4,
      purpose: row.purpose,
      paidBy: row.paidBy,
      state: row.state,
      handedInDay: row.handedInAt ? churchDate(row.handedInAt) : null,
      sentBackNote: (await notesFor(tx, a.userId)).get(row.id) ?? null,
      draft: row.draft,
      reading: row.readingState,
      canRead: getAiReceiptService() !== null,
      stamp: `${row.updatedAt.getTime()}`,
      confidence: (row.confidence ?? {}) as ReceiptView["confidence"],
      totalsDifferenceCents: flags?.totalsDifference ?? null,
      files: files.map((f) => ({
        id: f.id,
        kind: f.kind,
        mediaType: f.mediaType,
        hasReadable: f.readableKey !== null,
        pages: f.pages,
      })),
      splits,
      lines,
      ...charts,
      history: past.map((c) => ({ vendor: c.vendor, vendorName: c.vendorName ?? "", number: c.number, at: c.at.getTime(), correction: c.suggested !== null && c.suggested !== c.chosen })),
      usage: past.map((c) => ({ number: c.number, at: c.at.getTime() })),
      modelNumbers: flags?.modelAccounts ?? [],
      sameFile: sameFile ?? null,
      sameReceipt: sameReceipt ?? null,
    };
  });
}

// --- Adding -------------------------------------------------------------------

export type AddReceiptFile = {
  receiptId: string;
  fileId: string;
  /** A page added to a receipt that must already exist. */
  append: boolean;
  /** The last file of this upload: the receipt is ready to be read. */
  last: boolean;
  original: Uint8Array;
  readable: Uint8Array | null;
  /** The readable copy saved smaller, for the PDF (story 21.12). */
  print?: Uint8Array | null;
  thumbnail: Uint8Array | null;
};

export type AddedReceiptFile = { receiptId: string; duplicate: boolean; read: boolean };

async function pdfPages(bytes: Uint8Array): Promise<number | null> {
  try {
    return (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount();
  } catch {
    return null; // Kept all the same; only the page count is unknown.
  }
}

/** Deletes stored objects that no row came to hold, or that a delete queued. A failure stays queued for the daily purge. */
async function removeStored(keys: string[]) {
  if (keys.length === 0) return;
  await getDb().insert(storageDeletion).values(keys.map((storageKey) => ({ storageKey }))).onConflictDoNothing();
  for (const key of keys) {
    try {
      await getFileStore().delete(key);
      await getDb().transaction((tx) => storageDeletedTx(tx, key));
    } catch (error) {
      const fields = errorFields(error);
      console.error("receipt.file_delete_failed", fields);
      await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error)).catch((inner) => console.error("receipt.file_delete_failed", errorFields(inner)));
    }
  }
}

export async function addReceiptFile(actor: Actor | null, input: AddReceiptFile): Promise<ActionResult<AddedReceiptFile>> {
  const { receiptId, fileId, original } = input;
  const gone = () => fail<AddedReceiptFile>("not_found", "This receipt was not found.");
  if (!isId(receiptId) || !isId(fileId)) return gone();
  if (original.byteLength > RECEIPT_FILE_MAX_BYTES) return fail("too_large", RECEIPT_TOO_LARGE);
  const mediaType: ReceiptMediaType | null = sniffReceiptFile(original);
  if (!mediaType) return fail("wrong_type", RECEIPT_WRONG_TYPE);
  const isPdf = mediaType === "application/pdf";
  // The browser's copies are taken only when they are what they say: small JPEGs, of a picture.
  const copy = (bytes: Uint8Array | null, max: number) => (!isPdf && bytes && bytes.byteLength <= max && sniffReceiptFile(bytes) === "image/jpeg" ? bytes : null);
  const readable = copy(input.readable, RECEIPT_READABLE_MAX_BYTES);
  const thumbnail = copy(input.thumbnail, RECEIPT_THUMBNAIL_MAX_BYTES);
  // Kept only beside a readable copy, and only when it saves something.
  const smaller = copy(input.print ?? null, RECEIPT_PRINT_MAX_BYTES);
  const print = readable && smaller && smaller.byteLength < readable.byteLength ? smaller : null;
  const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", new Uint8Array(original))).toString("hex");
  const pages = isPdf ? await pdfPages(original) : null;

  // Checked before anything is stored, so a closed module or another person's receipt stores nothing.
  const user = await assertAccess(actor, { permission: "receipts.use", action: "receipt.file_added", record: { type: "receipt", id: receiptId } });
  if (!can(user, "receipts.use")) return gone();
  const [there] = await getDb().select({ ownerId: receipt.ownerId }).from(receipt).where(eq(receipt.id, receiptId));
  if (there ? there.ownerId !== user.userId : input.append) return gone();

  const key = () => `receipts/${crypto.randomUUID()}`;
  const stored: { key: string; bytes: Uint8Array; contentType: string }[] = [{ key: key(), bytes: original, contentType: mediaType }];
  const keep = (bytes: Uint8Array | null) => {
    if (!bytes) return null;
    const k = key();
    stored.push({ key: k, bytes, contentType: "image/jpeg" });
    return k;
  };
  const originalKey = stored[0]!.key;
  const readableKey = keep(readable);
  const thumbnailKey = keep(thumbnail);
  if (print) stored.push({ key: printKeyOf(readableKey!), bytes: print, contentType: "image/jpeg" });
  let used = false;
  try {
    for (const s of stored) await getFileStore().put(s.key, s.bytes, { contentType: s.contentType, size: s.bytes.byteLength });
    const result = await own<ActionResult<AddedReceiptFile> & { added?: boolean }>(
      actor,
      "receipt.file_added",
      receiptId,
      async (tx, a) => {
        if (!input.append) await tx.insert(receipt).values({ id: receiptId, ownerId: a.userId, paidBy: "church_card" }).onConflictDoNothing();
        const row = await ownReceiptTx(tx, a, receiptId, true);
        if (!row) return null;
        const files = await tx.select({ id: receiptFile.id, position: receiptFile.position }).from(receiptFile).where(eq(receiptFile.receiptId, receiptId));
        const already = files.some((f) => f.id === fileId); // A retry of an upload that got through.
        if (!already) {
          if (row.state !== "to_hand_in") return fail("handed_in", "This receipt has been handed in, so it cannot change.");
          if (files.length >= RECEIPT_MAX_FILES) return fail("too_many", `A receipt holds up to ${RECEIPT_MAX_FILES} files.`);
          await tx.insert(receiptFile).values({
            id: fileId,
            receiptId,
            position: files.reduce((max, f) => Math.max(max, f.position + 1), 0),
            kind: isPdf ? "pdf" : "image",
            originalKey,
            readableKey,
            thumbnailKey,
            mediaType,
            sizeBytes: original.byteLength,
            pages,
            sha256,
          });
        }
        const read = input.last && row.draft && getAiReceiptService() !== null;
        await tx
          .update(receipt)
          .set({ readingState: read ? "pending" : row.draft ? "skipped" : row.readingState, updatedAt: new Date() })
          .where(eq(receipt.id, receiptId));
        const [same] = await tx
          .select({ id: receipt.id })
          .from(receiptFile)
          .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
          .where(and(eq(receipt.ownerId, a.userId), ne(receipt.id, receiptId), eq(receiptFile.sha256, sha256)))
          .limit(1);
        return { ...ok({ receiptId, duplicate: !!same, read }), added: !already };
      },
      () => ({ fileId }),
    );
    if (!result) return gone();
    used = result.ok && result.added === true;
    return result.ok ? ok(result.data) : result;
  } finally {
    if (!used) await removeStored(stored.map((s) => s.key));
  }
}

// --- Reading ------------------------------------------------------------------

/** How long one reading may be in flight before another may start. */
const IN_FLIGHT_MS = 90_000;

/** Notes that a reading of this receipt starts, unless one is in flight or the person has had a day's readings. */
async function beginReadingTx(tx: Tx, ownerId: string, id: string): Promise<{ stop: "busy" | "limit" } | { job: ReadingJob }> {
  const [running] = await tx
    .select({ id: receiptReading.id })
    .from(receiptReading)
    .where(and(eq(receiptReading.receiptId, id), isNull(receiptReading.durationMs), gt(receiptReading.createdAt, new Date(Date.now() - IN_FLIGHT_MS))))
    .limit(1);
  if (running) return { stop: "busy" as const };
  const [{ n }] = await tx
    .select({ n: count() })
    .from(receiptReading)
    .innerJoin(receipt, eq(receipt.id, receiptReading.receiptId))
    .where(and(eq(receipt.ownerId, ownerId), gt(receiptReading.createdAt, new Date(Date.now() - 86_400_000))));
  if (n >= RECEIPT_READS_PER_DAY) return { stop: "limit" as const };
  const files = await tx.select().from(receiptFile).where(eq(receiptFile.receiptId, id)).orderBy(asc(receiptFile.position), asc(receiptFile.createdAt));
  const today = churchDate(new Date());
  const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(today));
  const chart = year === null ? [] : (await listAccounts(tx, year)).filter((c) => !c.retired);
  const readingId = uuidv7();
  await tx.insert(receiptReading).values({ id: readingId, receiptId: id, model: AI_DRAFT_MODEL });
  return { job: { readingId, files, chart, today } };
}

type ReadingJob = { readingId: string; files: (typeof receiptFile.$inferSelect)[]; chart: Account[]; today: string };

/** Sends the files to be read. Nothing is kept here and nothing is logged but an error code. */
async function readFiles(service: NonNullable<ReturnType<typeof getAiReceiptService>>, { files, chart, today }: ReadingJob) {
  const began = Date.now();
  let attempts = 0;
  let errorCode: string | null = null;
  let draft: ReturnType<typeof draftFromReading> | null = null;
  try {
    const input: ReceiptInputFile[] = [];
    let pdfPageCount = 0;
    let pdfBytes = 0;
    for (const f of files) {
      const isPdf = f.kind === "pdf";
      const key = isPdf ? f.originalKey : f.readableKey;
      if (!key) continue;
      if (isPdf) {
        pdfPageCount += f.pages ?? 1;
        pdfBytes += f.sizeBytes;
        if (pdfPageCount > RECEIPT_READ_PDF_PAGES || pdfBytes > RECEIPT_READ_PDF_BYTES) continue;
      }
      const stored = await getFileStore().get(key);
      if (stored) input.push({ mediaType: isPdf ? "application/pdf" : "image/jpeg", bytes: new Uint8Array(await new Response(stored.body).arrayBuffer()) });
    }
    if (input.length === 0) errorCode = "nothing_readable";
    else {
      const answer = await service.readReceipt({ files: input, accounts: chart.map((c) => ({ number: c.number, name: c.name })), today });
      attempts = answer.attempts;
      draft = draftFromReading(answer.result);
    }
  } catch (error) {
    errorCode = error instanceof AiReceiptError ? error.code : "unknown";
    attempts = error instanceof AiReceiptError ? error.attempts : attempts;
    console.error("receipt.reading_failed", { error: errorCode });
  }
  return { draft, attempts, errorCode, durationMs: Date.now() - began };
}

export type ReadOutcome = { state: ReadingState | "busy" | "limit" };

/**
 * Reads a draft receipt that waits to be read (`pending`), or again after a failure. The result fills only a draft that
 * the person has not saved; the check page keeps what they typed. The model's answer is not kept and nothing is logged
 * but an error code.
 */
export async function readReceipt(actor: Actor | null, id: string): Promise<ReadOutcome | null> {
  const service = getAiReceiptService();
  const start = await own(actor, "receipt.read", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    const none = (state: ReadOutcome["state"]) => ({ state, job: null });
    if (!row.draft || row.state !== "to_hand_in" || (row.readingState !== "pending" && row.readingState !== "failed")) return none(row.readingState);
    if (!service) {
      await tx.update(receipt).set({ readingState: "skipped", updatedAt: new Date() }).where(eq(receipt.id, id));
      return none("skipped");
    }
    const begun = await beginReadingTx(tx, a.userId, id);
    if ("stop" in begun) {
      if (begun.stop === "limit") await tx.update(receipt).set({ readingState: "failed", updatedAt: new Date() }).where(eq(receipt.id, id));
      return none(begun.stop);
    }
    await tx.update(receipt).set({ readingState: "pending", updatedAt: new Date() }).where(eq(receipt.id, id));
    return { state: "pending" as const, job: begun.job };
  });
  if (!start) return null;
  if (!start.job || !service) return { state: start.state };

  const { readingId, files } = start.job;
  const { draft, attempts, errorCode, durationMs } = await readFiles(service, start.job);

  const end = await own(actor, "receipt.reading_finished", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    await tx.update(receiptReading).set({ durationMs, attempts, errorCode }).where(eq(receiptReading.id, readingId));
    if (!row.draft || row.state !== "to_hand_in") return { state: row.readingState };
    const now = await tx.select({ id: receiptFile.id }).from(receiptFile).where(eq(receiptFile.receiptId, id));
    // A page came in while this was being read: read them all again.
    if (now.length !== files.length) return { state: "pending" as const };
    if (!draft) {
      await tx.update(receipt).set({ readingState: "failed", updatedAt: new Date() }).where(eq(receipt.id, id));
      return { state: "failed" as const };
    }
    await tx
      .update(receipt)
      .set({ ...draft.fields, readingState: "ok", updatedAt: new Date() })
      .where(eq(receipt.id, id));
    await tx.delete(receiptLineItem).where(eq(receiptLineItem.receiptId, id));
    if (draft.lines.length) await tx.insert(receiptLineItem).values(draft.lines.map((l, position) => ({ id: uuidv7(), receiptId: id, position, ...l })));
    return { state: "ok" as const };
  });
  return end;
}

/** What a second reading found, as the form takes it. Only what could be read is here. */
export type ReadAgain =
  | { state: "ok"; fields: Partial<Record<"vendor" | "date" | "total" | "tax" | "tip" | "paymentMethod" | "cardLast4", string>> }
  | { state: "busy" | "limit" | "failed" };

/**
 * Story 21.12: a saved receipt read again, after a page was added. What it finds is given to the form and saved only
 * when the person presses Save; the lines read from the receipt, which only show, are replaced now.
 */
export async function readReceiptAgain(actor: Actor | null, id: string): Promise<ActionResult<ReadAgain>> {
  const gone = () => fail<ReadAgain>("not_found", "This receipt was not found.");
  const service = getAiReceiptService();
  // Who may is settled first; only then whether reading is on.
  const start = await own(actor, "receipt.read", id, async (tx, a) => {
    if (!service) return { off: true as const };
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    if (row.draft || row.state !== "to_hand_in") return { refused: true as const };
    return beginReadingTx(tx, a.userId, id);
  });
  if (!start) return gone();
  if ("off" in start || !service) return fail("off", "Automatic reading is off.");
  if ("refused" in start) return fail("handed_in", "This receipt can't be read again.");
  if ("stop" in start) return ok({ state: start.stop });

  const { readingId } = start.job;
  const { draft, attempts, errorCode, durationMs } = await readFiles(service, start.job);
  const done = await own(actor, "receipt.reading_finished", id, async (tx, a) => {
    const row = await ownReceiptTx(tx, a, id, true);
    if (!row) return null;
    await tx.update(receiptReading).set({ durationMs, attempts, errorCode }).where(eq(receiptReading.id, readingId));
    if (!draft || row.draft || row.state !== "to_hand_in") return { state: "failed" as const };
    await tx.delete(receiptLineItem).where(eq(receiptLineItem.receiptId, id));
    if (draft.lines.length) await tx.insert(receiptLineItem).values(draft.lines.map((l, position) => ({ id: uuidv7(), receiptId: id, position, ...l })));
    const f = draft.fields;
    const read = {
      vendor: f.vendor,
      date: f.date ?? "",
      total: centsToInput(f.totalCents),
      tax: centsToInput(f.taxCents),
      tip: centsToInput(f.tipCents),
      paymentMethod: f.paymentMethod ?? "",
      cardLast4: f.cardLast4 ?? "",
    };
    return { state: "ok" as const, fields: Object.fromEntries(Object.entries(read).filter(([, v]) => v !== "")) };
  });
  return done ? ok(done) : gone();
}

// --- Saving -------------------------------------------------------------------

export type SaveReceiptInput = {
  vendor: string;
  date: string;
  total: string;
  tax: string;
  tip: string;
  paymentMethod: string;
  cardLast4: string;
  purpose: string;
  paidBy: PaidBy;
  /** None: the account waits. One: the whole total. Several: each with its amount. */
  splits: { accountId: string; amount: string }[];
  /** What the page suggested first, so a change of it is learned from. */
  suggestedAccountId: string | null;
};

const saveSchema = z.object({
  vendor: z.string().max(10_000),
  date: z.string().max(20),
  total: z.string().max(40),
  tax: z.string().max(40),
  tip: z.string().max(40),
  paymentMethod: z.string().max(1000),
  cardLast4: z.string().max(20),
  purpose: z.string().max(20_000),
  paidBy: z.enum(["own", "church_card"]),
  splits: z.array(z.object({ accountId: z.string().max(64), amount: z.string().max(40) })).max(100),
  suggestedAccountId: z.string().max(64).nullable(),
});

export async function saveReceipt(actor: Actor | null, id: string, input: SaveReceiptInput): Promise<ActionResult<{ id: string }>> {
  const gone = () => fail<{ id: string }>("not_found", "This receipt was not found.");
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success || !isId(id)) return gone();
  const v = parsed.data;

  // Story 21.12: as the old app, nothing has to be filled in. What is filled in has to make sense.
  const fields: Record<string, string> = {};
  const vendor = v.vendor.trim();
  if (vendor.length > VENDOR_MAX) fields.vendor = `Use at most ${VENDOR_MAX} characters.`;
  const date = v.date.trim();
  if (date && (!isDate(date) || date < "2000-01-01" || date > "2100-12-31")) fields.date = "Enter the date on the receipt, or leave it empty.";
  const amount = (text: string) => (text.trim() ? cents(text) : null);
  const total = amount(v.total);
  if (v.total.trim() && total === null) fields.total = "Enter the total, like 42.10, or leave it empty.";
  const tax = amount(v.tax);
  if (v.tax.trim() && tax === null) fields.tax = "Enter an amount, or leave it empty.";
  const tip = amount(v.tip);
  if (v.tip.trim() && tip === null) fields.tip = "Enter an amount, or leave it empty.";
  if (v.paymentMethod.trim().length > PAYMENT_MAX) fields.paymentMethod = `Use at most ${PAYMENT_MAX} characters.`;
  const last4 = v.cardLast4.trim();
  if (last4 && !/^[0-9]{4}$/.test(last4)) fields.cardLast4 = "Enter the last 4 digits only.";
  const purpose = v.purpose.trim();
  if (purpose.length > PURPOSE_MAX) fields.purpose = `Use at most ${PURPOSE_MAX} characters.`;

  const parts = v.splits.filter((s) => s.accountId || (v.splits.length > 1 && s.amount.trim()));
  if (parts.length > SPLIT_MAX) fields.splits = `Use at most ${SPLIT_MAX} parts.`;
  else if (v.splits.length > 1 && total === null) fields.total ??= "Enter the total to split it.";
  else if (v.splits.length > 1 && total !== null) {
    const amounts = v.splits.map((s) => (s.amount.trim() ? parseCents(s.amount) : null));
    if (v.splits.some((s) => !s.accountId) || amounts.some((a) => a === null)) fields.splits = "Choose an account and enter an amount for each part.";
    else if (new Set(v.splits.map((s) => s.accountId)).size !== v.splits.length) fields.splits = "Each account can appear only once in a split.";
    else {
      const sum = amounts.reduce<number>((a, b) => a + (b ?? 0), 0);
      if (sum !== total) fields.splits = `The split adds up to ${formatCents(sum)} but the total is ${formatCents(total)}.`;
    }
  }
  const invalid = () => fail<{ id: string }>("invalid", "Check the fields marked below.", fields);
  if (Object.keys(fields).length) return invalid();

  const result = await own<ActionResult<{ id: string }> & { as?: string; handInId?: string | null }>(actor, "receipt.saved", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    const { row } = found;
    if (found.locked) return fail("handed_in", "This receipt has been handed in, so it cannot change.");
    if (found.handedIn) {
      // The hand-in's total is made of these.
      const missing: Record<string, string> = {};
      if (!date) missing.date = "It is handed in, so it needs a date.";
      if (total === null) missing.total = "It is handed in, so it needs a total.";
      if (Object.keys(missing).length) return fail("invalid", "Check the fields marked below.", missing);
    }
    const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(date));
    const chart = year === null ? [] : await listAccounts(tx, year);
    const had = await tx.select({ accountId: receiptSplit.accountId }).from(receiptSplit).where(eq(receiptSplit.receiptId, id));
    const usable = (accountId: string) => chart.some((c) => c.id === accountId && (!c.retired || had.some((h) => h.accountId === accountId)));
    if (!parts.every((p) => usable(p.accountId))) return fail("invalid", "Check the fields marked below.", { splits: `Choose an account from the ${year ?? ""} chart.` });

    const vendorNormalized = normalizeVendor(vendor);
    const saved = {
      vendor,
      vendorNormalized,
      name: vendor === row.vendor && row.name ? row.name : vendor,
      date: date || null,
      totalCents: total,
      taxCents: tax,
      tipCents: tip,
      paymentMethod: v.paymentMethod.trim() || null,
      cardLast4: last4 || null,
      purpose,
      paidBy: v.paidBy,
      state: stateFor(row.state, v.paidBy),
      draft: false,
      // A reading still waited for has nothing left to fill.
      readingState: row.readingState === "pending" ? ("skipped" as const) : row.readingState,
      updatedAt: new Date(),
    };
    await tx.update(receipt).set(saved).where(eq(receipt.id, id));
    await tx.delete(receiptSplit).where(eq(receiptSplit.receiptId, id));
    if (parts.length) {
      await tx.insert(receiptSplit).values(
        parts.map((p, position) => ({ id: uuidv7(), receiptId: id, accountId: p.accountId, amountCents: v.splits.length > 1 ? parseCents(p.amount) : total, position })),
      );
    }
    await tx.delete(receiptAccountChoice).where(and(eq(receiptAccountChoice.receiptId, id), eq(receiptAccountChoice.ownerId, a.userId)));
    if (vendorNormalized && parts.length) {
      const suggested = v.suggestedAccountId && chart.some((c) => c.id === v.suggestedAccountId) ? v.suggestedAccountId : null;
      await tx.insert(receiptAccountChoice).values(
        parts.map((p) => ({ id: uuidv7(), ownerId: a.userId, receiptId: id, vendorNormalized, suggestedAccountId: suggested, chosenAccountId: p.accountId })),
      );
    }
    return found.handedIn ? { ...ok({ id }), as: "receipt.corrected", handInId: found.handInId } : ok({ id });
  }, handInDetails);
  if (!result) return gone();
  return result.ok ? ok(result.data) : result;
}

// --- Deleting -----------------------------------------------------------------

/** Deletes one's own receipt, and its stored files through the storage deletion queue. A handed-in one leaves its hand-in. */
export async function deleteReceipt(actor: Actor | null, id: string): Promise<ActionResult<{ id: string }>> {
  const done = await own<ActionResult<{ id: string }> & { keys?: string[]; handInId?: string | null }>(actor, "receipt.deleted", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    if (found.locked) return fail("handed_in", "This receipt has been handed in, so it cannot be deleted.");
    if (found.handedIn) await putBackTx(tx, a.userId, "receipt", id);
    const files = await tx.select().from(receiptFile).where(eq(receiptFile.receiptId, id));
    // The print copy has no column of its own: deleting one that was never stored does nothing.
    const keys = files.flatMap((f) => [f.originalKey, f.readableKey, f.readableKey && printKeyOf(f.readableKey), f.thumbnailKey]).filter((k): k is string => k !== null);
    if (keys.length) await tx.insert(storageDeletion).values(keys.map((storageKey) => ({ storageKey }))).onConflictDoNothing();
    // A hand-in that let go of it (sent back or taken back) still names it.
    await tx.delete(receiptHandInItem).where(and(eq(receiptHandInItem.receiptId, id), sql`${receiptHandInItem.releasedAt} is not null`));
    await tx.delete(receipt).where(eq(receipt.id, id));
    if (found.handInId) await closeIfEmptyTx(tx, found.handInId);
    return { ...ok({ id }), keys, handInId: found.handInId };
  }, handInDetails);
  if (!done) return fail("not_found", "This receipt was not found.");
  if (!done.ok) return done;
  await removeStored(done.keys ?? []);
  return ok(done.data);
}

/** "Church card" or "My own money", changed from the list, on the same terms as saving. */
export async function setReceiptPaidBy(actor: Actor | null, id: string, paidBy: PaidBy): Promise<ActionResult<{ id: string }>> {
  if (paidBy !== "own" && paidBy !== "church_card") return fail("invalid_input", "Choose how it was paid.");
  const done = await own<ActionResult<{ id: string }> & { handInId?: string | null }>(actor, "receipt.paid_by_changed", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    if (found.locked) return fail("handed_in", "This receipt has been handed in, so it cannot be changed.");
    await tx.update(receipt).set({ paidBy, state: stateFor(found.row.state, paidBy), updatedAt: new Date() }).where(eq(receipt.id, id));
    return { ...ok({ id }), handInId: found.handInId };
  }, handInDetails);
  if (!done) return fail("not_found", "This receipt was not found.");
  return done.ok ? ok(done.data) : done;
}

/** Story 21.12: one handed-in receipt back to "to hand in" by itself. Pressed twice, it is put back once. */
export async function putBackReceipt(actor: Actor | null, id: string): Promise<ActionResult<{ id: string }>> {
  const done = await own<ActionResult<{ id: string }> & { handInId?: string | null }>(actor, "receipt.put_back", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    if (found.locked) return fail("handed_in", "Finance is in use, so it stays handed in.");
    if (found.handedIn) await putBackTx(tx, a.userId, "receipt", id);
    return { ...ok({ id }), handInId: found.handInId };
  }, handInDetails);
  if (!done) return fail("not_found", "This receipt was not found.");
  return done.ok ? ok(done.data) : done;
}

// --- Files --------------------------------------------------------------------

export type FileVariant = "original" | "readable" | "thumbnail";

export async function getReceiptFile(actor: Actor | null, fileId: string, variant: FileVariant) {
  if (!isId(fileId)) return null;
  const found = await own(
    actor,
    "receipt_file.viewed",
    null,
    async (tx, a) => {
      const [row] = await tx
        .select({ file: receiptFile })
        .from(receiptFile)
        .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
        .where(and(eq(receiptFile.id, fileId), eq(receipt.ownerId, a.userId)));
      return row?.file ?? null;
    },
    () => ({ fileId }),
  );
  if (!found) return null;
  const key = variant === "original" ? found.originalKey : variant === "readable" ? found.readableKey : found.thumbnailKey;
  if (!key) return null;
  const stored = await getFileStore().get(key);
  return stored ? { stored, mediaType: variant === "original" ? found.mediaType : "image/jpeg" } : null;
}

// --- Saved filters (story 21.12) ----------------------------------------------

async function savedFiltersTx(tx: Tx, userId: string, lock = false) {
  const query = tx.select({ saved: receiptPerson.savedFilters }).from(receiptPerson).where(eq(receiptPerson.userId, userId));
  const [row] = await (lock ? query.for("update") : query);
  return readSavedFilters(row?.saved);
}

export async function listSavedFilters(actor: Actor | null): Promise<SavedFilter[]> {
  return (await own(actor, "receipt_person.filters_viewed", null, (tx, a) => savedFiltersTx(tx, a.userId))) ?? [];
}

async function changeSavedFilters(actor: Actor | null, action: string, change: (saved: SavedFilter[]) => SavedFilter[] | string): Promise<ActionResult<{ saved: SavedFilter[] }>> {
  const done = await own<ActionResult<{ saved: SavedFilter[] }>>(actor, action, null, async (tx, a) => {
    // The row is made first, so that two presses wait for each other on it.
    await tx.insert(receiptPerson).values({ userId: a.userId }).onConflictDoNothing();
    const next = change(await savedFiltersTx(tx, a.userId, true));
    if (typeof next === "string") return fail("invalid", next);
    await tx.update(receiptPerson).set({ savedFilters: next, updatedAt: new Date() }).where(eq(receiptPerson.userId, a.userId));
    return ok({ saved: next });
  });
  return done ?? fail("not_found", "Receipts isn't available.");
}

/** The same name again replaces it, as in the old app. */
export async function saveFilter(actor: Actor | null, input: unknown) {
  const parsed = savedFilterSchema.safeParse(input);
  if (!parsed.success) return fail<{ saved: SavedFilter[] }>("invalid", `Give the filter a name of up to ${SAVED_FILTER_NAME_MAX} characters.`);
  const filter = parsed.data;
  return changeSavedFilters(actor, "receipt_person.filter_saved", (saved) => {
    const at = saved.findIndex((s) => s.name === filter.name);
    if (at >= 0) return saved.with(at, filter);
    return saved.length >= SAVED_FILTERS_MAX ? `You can keep up to ${SAVED_FILTERS_MAX} filters. Delete one first.` : [...saved, filter];
  });
}

export async function deleteFilter(actor: Actor | null, name: string) {
  return changeSavedFilters(actor, "receipt_person.filter_deleted", (saved) => saved.filter((s) => s.name !== name));
}
