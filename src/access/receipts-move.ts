import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { user } from "@/src/core/schema";
import { storageDeletedTx, storageDeleteFailedTx } from "@/src/hiring/purge";
import { storageDeletion } from "@/src/hiring/schema";
import { getDb, type Tx } from "@/src/platform/db";
import { getFileStore } from "@/src/platform/files";
import { sniffReceiptFile } from "@/src/receipts/file-kind";
import { RECEIPT_FILE_MAX_BYTES } from "@/src/receipts/model";
import { applyPersonTx, applySharedTx, lockMove, MissingCopy } from "@/src/receipts/move/apply";
import { personSchema, sharedSchema } from "@/src/receipts/move/input";
import { moveId, NO_DATE, oldTotals, receiptName, yearTotals, type YearTotals } from "@/src/receipts/move/mapping";
import type { PortalChoice } from "@/src/receipts/move/match";
import { MOVE_ACTIONS, personExists, planPerson, planShared, storedCopies, type PersonPlan } from "@/src/receipts/move/plan";
import { takeBackCounts, takeBackTx, type TakeBackCounts } from "@/src/receipts/move/take-back";
import { FILE_VARIANTS, isEmptyDraft, MOVE_READABLE_MAX_BYTES, MOVE_REQUEST_MAX_CHARS, MOVE_THUMBNAIL_MAX_BYTES, VERIFY_AT_ONCE, type FileVariant, type OldPerson, type OldShared } from "@/src/receipts/move/wire";
import { receipt, receiptFile, receiptTrip } from "@/src/receipts/schema";
import { readReceiptSettings } from "@/src/receipts/settings";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * Moving from the old receipt app (story 21.6), for `receipts.move` (admins) only, checked on every request. The backup is
 * opened in the browser; what arrives here is checked again. Events and logs hold ids, counts and kinds: never an
 * amount, a vendor, a place or a file name.
 */

const PERMISSION = "receipts.move" as const;

export type { PortalChoice, TakeBackCounts, YearTotals };

class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const UNREADABLE = "Some of this backup can't be read. Make a new backup in the old app and try that one.";
const NO_PERSON = "That person isn't in the portal any more. Reload the page.";
export const TAKE_BACK_CLOSED = "Receipts is open to everyone now, so the move can't be taken back.";

async function attempt<T>(actor: Actor | null, action: string, work: (actor: UserActor) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const allowed = await assertAccess(actor, { permission: PERMISSION, action, record: { type: "receipt_move" } });
    return ok(await work(allowed));
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message);
    if (error instanceof MissingCopy) return fail("missing_file", error.message);
    throw error;
  }
}

function recorded<T>(actor: Actor | null, action: string, record: { type: string; id?: string | null }, run: (tx: Tx, actor: UserActor) => Promise<T>, details: (r: NonNullable<T>) => Record<string, unknown> = () => ({})) {
  return withAccess<T>(actor, { permission: PERMISSION, action, record, details: (r) => details(r as NonNullable<T>) }, run);
}

type PersonRequest = { userId: string; shared: OldShared; person: OldPerson };

/** A request is JSON text, so a large person's rows go as one piece. */
function read(raw: unknown): unknown {
  if (typeof raw !== "string" || raw.length > MOVE_REQUEST_MAX_CHARS) throw new Refusal("too_large", "There is too much here for one step.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new Refusal("invalid_input", UNREADABLE);
  }
}

async function personRequest(raw: unknown): Promise<PersonRequest> {
  const body = read(raw) as { userId?: unknown; shared?: unknown; person?: unknown };
  const shared = sharedSchema.safeParse(body?.shared);
  const person = personSchema.safeParse(body?.person);
  if (!shared.success || !person.success) throw new Refusal("invalid_input", UNREADABLE);
  if (typeof body.userId !== "string" || !/^[0-9a-f-]{36}$/.test(body.userId) || !(await personExists(getDb(), body.userId))) throw new Refusal("no_person", NO_PERSON);
  return { userId: body.userId, shared: shared.data, person: person.data };
}

// --- The page -------------------------------------------------------------------

export type MovePage = { people: PortalChoice[]; openToEveryone: boolean; counts: TakeBackCounts };

export async function getMovePage(actor: Actor | null): Promise<MovePage> {
  return recorded(actor, "receipt_move.viewed", { type: "receipt_move" }, async (tx) => ({
    people: await tx.select({ id: user.id, name: user.name, email: user.email, active: user.active }).from(user).orderBy(asc(user.name), asc(user.id)),
    openToEveryone: (await readReceiptSettings(tx)).openTo === "everyone",
    counts: await takeBackCounts(tx),
  }));
}

// --- Check ----------------------------------------------------------------------

export type CheckYear = YearTotals & { toHandIn: number; drafts: number; handedIn: number; paidBack: number; done: number; tripsToHandIn: number; tripsHandedIn: number };
export type PersonCheck = {
  years: CheckYear[];
  /** What this run would add. */
  adds: { receipts: number; files: number; trips: number; usualTrips: number };
  already: { receipts: number; trips: number };
  emptyDrafts: number;
  problems: string[];
};

function becomes(totals: YearTotals[], plan: PersonPlan): CheckYear[] {
  const years = new Map(totals.map((t) => [t.year, { ...t, toHandIn: 0, drafts: 0, handedIn: 0, paidBack: 0, done: 0, tripsToHandIn: 0, tripsHandedIn: 0 }]));
  // Mapped dates, so a date that is not real is counted under "No date" here as it is in the portal.
  const at = (date: string | null) => years.get(date?.slice(0, 4) ?? NO_DATE) ?? years.get(NO_DATE);
  for (const { row } of plan.receipts) {
    const y = at(row.date);
    if (!y) continue;
    if (row.draft) y.drafts++;
    else if (row.state === "to_hand_in") y.toHandIn++;
    else if (row.state === "handed_in") y.handedIn++;
    else if (row.state === "paid_back") y.paidBack++;
    else y.done++;
  }
  for (const t of plan.trips) {
    const y = at(t.date);
    if (y) y[t.state === "handed_in" ? "tripsHandedIn" : "tripsToHandIn"]++;
  }
  return [...years.values()];
}

/** Writes nothing but the record that it was looked at. */
export async function checkMovePerson(actor: Actor | null, raw: unknown): Promise<ActionResult<PersonCheck>> {
  return attempt(actor, "receipt_move.checked", async () => {
    const { userId, shared, person } = await personRequest(raw);
    return recorded(actor, "receipt_move.checked", { type: "receipt_person", id: userId }, async (tx) => {
      const plan = await planPerson(tx, userId, shared, person);
      return {
        years: becomes(oldTotals(person), plan),
        adds: { receipts: plan.receipts.length, files: plan.files.length, trips: plan.trips.length, usualTrips: plan.usualTrips.length },
        already: plan.already,
        emptyDrafts: plan.emptyDrafts,
        problems: plan.problems,
      };
    });
  });
}

export type SharedCheck = { accounts: number; rates: number; church: boolean; problems: string[] };

export async function checkMoveShared(actor: Actor | null, raw: unknown): Promise<ActionResult<SharedCheck>> {
  return attempt(actor, "receipt_move.checked", async () => {
    const shared = sharedSchema.safeParse(read(raw));
    if (!shared.success) throw new Refusal("invalid_input", UNREADABLE);
    return recorded(actor, "receipt_move.checked", { type: "receipt_move" }, async (tx) => {
      const plan = await planShared(tx, shared.data);
      return { accounts: plan.accounts.add.length, rates: plan.rates.add.length, church: plan.church !== null, problems: plan.problems };
    });
  });
}

// --- Move -----------------------------------------------------------------------

export async function moveShared(actor: Actor | null, raw: unknown): Promise<ActionResult<{ accounts: number; rates: number; church: boolean }>> {
  return attempt(actor, MOVE_ACTIONS.sharedMoved, async () => {
    const shared = sharedSchema.safeParse(read(raw));
    if (!shared.success) throw new Refusal("invalid_input", UNREADABLE);
    return recorded(
      actor,
      MOVE_ACTIONS.sharedMoved,
      { type: "receipt_move" },
      (tx, a) => applySharedTx(tx, shared.data, a.userId),
      (r) => r,
    );
  });
}

export type NeededCopy = { fileId: string; slot: FileVariant; source: FileVariant };

/** The copies still to send for one person, those already stored and checked left out. */
export async function planMoveFiles(actor: Actor | null, raw: unknown): Promise<ActionResult<{ needed: NeededCopy[] }>> {
  return attempt(actor, "receipt_move.planned", async () => {
    const { userId, shared, person } = await personRequest(raw);
    return recorded(actor, "receipt_move.planned", { type: "receipt_person", id: userId }, async (tx) => {
      const plan = await planPerson(tx, userId, shared, person);
      const stored = await storedCopies(tx, plan.files.map((f) => f.oldId));
      return { needed: plan.uploads.filter((u) => !stored.has(`${u.fileId}\n${u.slot}`)) };
    });
  });
}

const sha256Of = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const MAX_BYTES: Record<FileVariant, number> = { original: RECEIPT_FILE_MAX_BYTES, readable: MOVE_READABLE_MAX_BYTES, thumbnail: MOVE_THUMBNAIL_MAX_BYTES };

/** A stored file's size and sha256, read a piece at a time: a Worker has little memory. */
async function digest(body: ReadableStream<Uint8Array>) {
  const hash = createHash("sha256");
  let size = 0;
  const reader = body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    hash.update(part.value);
    size += part.value.byteLength;
  }
  return { size, sha256: hash.digest("hex") };
}

/** The same bytes of the same old file always land under the same key, so a run that stopped carries on. */
function keyFor(oldFileId: string, slot: FileVariant, sha256: string) {
  return moveId("stored", `${oldFileId}:${slot}:${sha256}`);
}

/**
 * Stores one copy of one file, untouched, and reads it back to check its sha256. A file that is not the kind it should
 * be is not stored; that is recorded, so the move leaves it out and says so.
 */
export async function storeMoveFile(actor: Actor | null, input: { fileId: string; slot: string; bytes: Uint8Array }): Promise<ActionResult<{ stored: boolean }>> {
  return attempt(actor, MOVE_ACTIONS.fileStored, async () => {
    const { fileId, bytes } = input;
    const slot = FILE_VARIANTS.find((v) => v === input.slot);
    if (!slot || !fileId || fileId.length > 100) throw new Refusal("invalid_input", UNREADABLE);
    if (!bytes.byteLength || bytes.byteLength > MAX_BYTES[slot]) throw new Refusal("too_large", "A file is larger than the limit.");
    const type = sniffReceiptFile(bytes);
    const usable = slot === "original" ? type !== null : type === "image/jpeg";
    const sha256 = sha256Of(bytes);
    const id = keyFor(fileId, slot, sha256);
    const key = `receipts/${id}`;
    if (usable) {
      const [held] = await getDb()
        .select({ id: receiptFile.id })
        .from(receiptFile)
        .where(sql`${key} in (${receiptFile.originalKey}, ${receiptFile.readableKey}, ${receiptFile.thumbnailKey})`)
        .limit(1);
      // A file a receipt already holds is never written again.
      if (!held) {
        await getDb().delete(storageDeletion).where(eq(storageDeletion.storageKey, key));
        await getFileStore().put(key, bytes, { contentType: type!, size: bytes.byteLength });
      }
      const back = await getFileStore().get(key);
      if (!back || (await digest(back.body)).sha256 !== sha256) throw new Refusal("not_stored", "A file didn't store correctly. Try the move again.");
    }
    await recorded(actor, MOVE_ACTIONS.fileStored, { type: "receipt_move_file", id }, async () => true, () => ({ oldFileId: fileId, slot, sha256, size: bytes.byteLength, type: type ?? "unknown", usable }));
    return { stored: usable };
  });
}

export type PersonMoved = { receipts: number; files: number; trips: number; usualTrips: number; problems: string[] };

/** All of one person's rows in one change. Their files are stored first. */
export async function movePerson(actor: Actor | null, raw: unknown): Promise<ActionResult<PersonMoved>> {
  return attempt(actor, MOVE_ACTIONS.personMoved, async () => {
    const { userId, shared, person } = await personRequest(raw);
    const moved = await recorded(
      actor,
      MOVE_ACTIONS.personMoved,
      { type: "receipt_person", id: userId },
      async (tx) => {
        await lockMove(tx);
        return applyPersonTx(tx, userId, person, await planPerson(tx, userId, shared, person));
      },
      (r) => ({ receipts: r.receipts, files: r.files, trips: r.trips, usualTrips: r.usualTrips, handIns: r.handedIn, filled: r.filled }),
    );
    return { receipts: moved.receipts, files: moved.files, trips: moved.trips, usualTrips: moved.usualTrips, problems: moved.problems };
  });
}

// --- Compare --------------------------------------------------------------------

export type PersonCompare = {
  years: { year: string; old: YearTotals; new: YearTotals }[];
  same: boolean;
  differences: string[];
  /** The moved files to open and check, by the portal's ids. */
  fileIds: string[];
};

const zero = (year: string): YearTotals => ({ year, receipts: 0, cents: 0, trips: 0, miles: 0, files: 0 });

/** The backup's rows added up beside the portal's own rows added up again. */
export async function compareMovePerson(actor: Actor | null, raw: unknown): Promise<ActionResult<PersonCompare>> {
  return attempt(actor, "receipt_move.compared", async () => {
    const { userId, person } = await personRequest(raw);
    return recorded(actor, "receipt_move.compared", { type: "receipt_person", id: userId }, async (tx) => {
      const oldReceipts = person.receipts.filter((r) => !isEmptyDraft(r));
      const receiptIds = oldReceipts.map((r) => r.id);
      const tripIds = person.trips.map((t) => t.id);
      const rows = receiptIds.length ? await tx.select().from(receipt).where(and(eq(receipt.ownerId, userId), inArray(receipt.oldId, receiptIds))) : [];
      const trips = tripIds.length ? await tx.select().from(receiptTrip).where(and(eq(receiptTrip.ownerId, userId), inArray(receiptTrip.oldId, tripIds))) : [];
      const files = rows.length
        ? await tx.select({ id: receiptFile.id, receiptId: receiptFile.receiptId }).from(receiptFile).where(and(inArray(receiptFile.receiptId, rows.map((r) => r.id)), isNotNull(receiptFile.oldId)))
        : [];
      const filesOf = new Map<string, number>();
      for (const f of files) filesOf.set(f.receiptId, (filesOf.get(f.receiptId) ?? 0) + 1);

      const before = oldTotals(person);
      const after = yearTotals(
        rows.map((r) => ({ date: r.date, cents: r.totalCents, files: filesOf.get(r.id) ?? 0 })),
        trips,
      );
      const order = [...new Set([...before, ...after].map((t) => t.year))].sort((a, b) => Number(a === NO_DATE) - Number(b === NO_DATE) || b.localeCompare(a));
      const years = order.map((year) => ({ year, old: before.find((t) => t.year === year) ?? zero(year), new: after.find((t) => t.year === year) ?? zero(year) }));

      const differences: string[] = [];
      const byOld = new Map(rows.map((r) => [r.oldId!, r]));
      for (const old of oldReceipts) {
        const now = byOld.get(old.id);
        const name = receiptName(old);
        if (!now) {
          differences.push(`${name}: not in the portal for this person.`);
          continue;
        }
        const changed = now.updatedAt.getTime() !== now.createdAt.getTime() ? " It was changed in the portal after the move." : "";
        if ((now.totalCents ?? null) !== (old.totalCents ?? null)) differences.push(`${name}: the total is not the same.${changed}`);
        if ((now.date ?? null) !== (old.date ?? null)) differences.push(`${name}: the date is not the same.${changed}`);
        if ((filesOf.get(now.id) ?? 0) < old.files.length) differences.push(`${name}: ${old.files.length - (filesOf.get(now.id) ?? 0)} of its files did not move.`);
      }
      const tripByOld = new Map(trips.map((t) => [t.oldId!, t]));
      for (const old of person.trips) {
        const now = tripByOld.get(old.id);
        if (!now) differences.push(`Trip on ${old.date}: not in the portal for this person.`);
        else if (now.miles !== old.miles || now.roundTrip !== old.roundTrip || now.date !== old.date) {
          differences.push(`Trip on ${old.date}: it is not the same${now.updatedAt.getTime() !== now.createdAt.getTime() ? ". It was changed in the portal after the move." : "."}`);
        }
      }
      const same = differences.length === 0 && years.every((y) => (["receipts", "cents", "trips", "miles", "files"] as const).every((k) => y.old[k] === y.new[k]));
      return { years, same, differences, fileIds: files.map((f) => f.id) };
    });
  });
}

/** Opens moved files from storage: the original's sha256 and size, and that the copies beside it are there. */
export async function verifyMovedFiles(actor: Actor | null, ids: unknown): Promise<ActionResult<{ checked: number; bad: number }>> {
  return attempt(actor, "receipt_move.files_verified", async () => {
    if (!Array.isArray(ids) || ids.length > VERIFY_AT_ONCE || !ids.every((i) => typeof i === "string" && /^[0-9a-f-]{36}$/.test(i))) throw new Refusal("invalid_input", UNREADABLE);
    const rows = await recorded(actor, "receipt_move.files_verified", { type: "receipt_move" }, async (tx) =>
      ids.length ? tx.select().from(receiptFile).where(and(inArray(receiptFile.id, ids as string[]), isNotNull(receiptFile.oldId))) : [],
      (r) => ({ count: r.length }),
    );
    let bad = 0;
    for (const f of rows) {
      let good = true;
      const original = await getFileStore().get(f.originalKey);
      const found = original ? await digest(original.body) : null;
      if (!found || found.size !== f.sizeBytes || found.sha256 !== f.sha256) good = false;
      for (const key of [f.readableKey, f.thumbnailKey]) {
        if (!key) continue;
        const copy = await getFileStore().get(key);
        if (!copy) good = false;
        else await copy.body.cancel();
      }
      if (!good) bad++;
    }
    return { checked: rows.length, bad };
  });
}

// --- Take it back ---------------------------------------------------------------

/** Files deleted while the person waits; the daily clean-up deletes the rest of the queue. */
const DELETE_NOW = 100;

export async function takeBackMove(actor: Actor | null): Promise<ActionResult<TakeBackCounts>> {
  return attempt(actor, MOVE_ACTIONS.takenBack, async () => {
    const done = await recorded(
      actor,
      MOVE_ACTIONS.takenBack,
      { type: "receipt_move" },
      async (tx, a) => {
        await lockMove(tx);
        if ((await readReceiptSettings(tx)).openTo === "everyone") throw new Refusal("open", TAKE_BACK_CLOSED);
        return takeBackTx(tx, a.userId);
      },
      (r) => ({ receipts: r.receipts, trips: r.trips, usualTrips: r.usualTrips, kept: r.kept, files: r.keys.length }),
    );
    for (const key of done.keys.slice(0, DELETE_NOW)) {
      try {
        await getFileStore().delete(key);
        await getDb().transaction((tx) => storageDeletedTx(tx, key));
      } catch (error) {
        const fields = errorFields(error);
        console.error("receipt_move.file_delete_failed", fields);
        await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error)).catch((inner) => console.error("receipt_move.file_delete_failed", errorFields(inner)));
      }
    }
    return { receipts: done.receipts, trips: done.trips, usualTrips: done.usualTrips, kept: done.kept, setup: done.setup };
  });
}
