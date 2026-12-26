/** What goes into the PDF and the spreadsheet of hand-ins, one's own or finance's. */

import { inArray } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { readHandIns, toHandIn, listedReceipts, type HandInSummary } from "@/data/receipts/hand-in";
import { type HandInReceipt } from "@/data/receipts/hand-in-model";
import { printKeyOf } from "@/data/receipts/model";
import type { PacketFile } from "@/data/receipts/packet";
import type { SheetGroup } from "@/data/receipts/spreadsheet";
import { receiptFile } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { financeInUseTx } from "./receipts-finance";
import { matches } from "./receipts-hand-in-finance";
import { run } from "./receipts-hand-in-access";
import { isId } from "@/data/core/ids";

export type ExportReceipt = HandInReceipt & { files: (PacketFile & { id: string })[] };
/** `asBefore`: Finance is not in use (story 21.11). */
export type ExportData = { groups: (SheetGroup & { receipts: ExportReceipt[] })[]; asBefore?: boolean };

/** `listIds`: the receipts of a filtered list, handed in or not (story 21.12). */
export type OwnSelection = { handInId: string } | { all: true | "receipts" } | { receiptIds: string[]; tripIds: string[] } | { listIds: string[] };

const stateWords: Record<string, string> = { to_hand_in: "To hand in", open: "Handed in", finished: "Paid back or done" };

const bytesOf = async (key: string) => {
  const stored = await getFileStore().get(key);
  return stored ? new Uint8Array(await new Response(stored.body).arrayBuffer()) : null;
};

/** Each receipt's files, ready to be read one at a time after the transaction has ended. */
export async function withFiles<R extends { id: string }>(tx: Tx, receipts: R[]): Promise<(R & Pick<ExportReceipt, "files">)[]> {
  const ids = receipts.map((r) => r.id);
  const rows = ids.length ? await tx.select().from(receiptFile).where(inArray(receiptFile.receiptId, ids)).orderBy(receiptFile.position, receiptFile.createdAt) : [];
  return receipts.map((r) => ({
    ...r,
    files: rows
      .filter((f) => f.receiptId === r.id)
      .map((f) => {
        // A photo is printed from its readable copy; a JPEG with none prints as it is.
        const key = f.kind === "pdf" ? f.originalKey : (f.readableKey ?? (f.mediaType === "image/jpeg" ? f.originalKey : null));
        // Its smaller print copy when it has one (story 21.12); older photos have none, and are asked for it once.
        let print = f.kind !== "pdf" && f.readableKey ? printKeyOf(f.readableKey) : null;
        const load = async () => {
          const smaller = print ? await bytesOf(print) : null;
          if (smaller) return smaller;
          print = null;
          return bytesOf(key!);
        };
        return { id: f.id, kind: f.kind, sizeBytes: f.sizeBytes, load: key ? load : null };
      }),
  }));
}

const groupOf = async (tx: Tx, h: HandInSummary, financeInUse = true) => ({ person: h.ownerName, state: stateWords[financeInUse ? h.state : "open"]!, handedInAt: h.handedInAt, receipts: await withFiles(tx, h.content.receipts), trips: h.content.trips });

/** One's own: a hand-in, or what is ticked and ready. Changes nothing. */
export async function getMyExport(actor: Actor | null, selection: OwnSelection): Promise<ExportData | null> {
  return run(
    actor,
    "receipts.use",
    "receipt.export_made",
    null,
    async (tx, a) => {
      const finance = await financeInUseTx(tx);
      if ("handInId" in selection) {
        if (!isId(selection.handInId)) return null;
        const [found] = await readHandIns(tx, { id: selection.handInId, ownerId: a.userId });
        return found ? { groups: [await groupOf(tx, found, finance)], asBefore: !finance } : null;
      }
      if ("listIds" in selection) {
        const found = await listedReceipts(tx, a.userId, selection.listIds.filter(isId));
        const words = (state: string) => (state === "to_hand_in" ? stateWords.to_hand_in! : !finance || state === "handed_in" ? stateWords.open! : stateWords.finished!);
        const groups = [];
        for (const rows of Map.groupBy(found, (r) => `${words(r.state)}|${r.handedInAt?.toISOString() ?? ""}`).values()) {
          groups.push({ person: a.name, state: words(rows[0]!.state), handedInAt: rows[0]!.handedInAt, receipts: await withFiles(tx, rows.map((r) => r.view)), trips: [] });
        }
        return groups.length ? { groups, asBefore: !finance } : null;
      }
      const all = await toHandIn(tx, a.userId);
      const wanted = "all" in selection ? null : new Set([...selection.receiptIds, ...selection.tripIds]);
      const pick = (x: { id: string; problem: string | null }) => (wanted ? wanted.has(x.id) : !x.problem);
      const receipts = all.receipts.filter((r) => r.problem !== "check" && pick(r));
      return { groups: [{ person: a.name, state: stateWords.to_hand_in!, handedInAt: null, receipts: await withFiles(tx, receipts), trips: "all" in selection && selection.all === "receipts" ? [] : all.trips.filter(pick) }], asBefore: !finance };
    },
    (r) => ({ count: r.groups.reduce((n, g) => n + g.receipts.length + g.trips.length, 0) }),
  );
}

/** Finance: one hand-in, or every one that is waiting or finished. */
export async function getFinanceExport(actor: Actor | null, selection: { handInId: string } | { state: "open" | "finished"; person?: string; year?: string }): Promise<ExportData | null> {
  const id = "handInId" in selection && isId(selection.handInId) ? selection.handInId : null;
  return run(
    actor,
    "receipts.finance",
    "receipt_hand_in.export_made",
    id,
    async (tx) => {
      if ("handInId" in selection && !id) return null;
      const found = "state" in selection ? (await readHandIns(tx, { state: selection.state })).filter((h) => matches(h, selection)) : await readHandIns(tx, { id: id! });
      if (!found.length && id) return null;
      const groups = [];
      for (const h of found.reverse()) groups.push(await groupOf(tx, h));
      return { groups };
    },
    (r) => ({ count: r.groups.length }),
  );
}
