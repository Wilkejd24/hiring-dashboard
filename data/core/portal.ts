import { asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import type { PortalLinkInput, PortalLinkItem, PortalNotice, PortalNoticeInput, PortalPlace } from "./portal-model";
import { portalLink, portalNotice } from "./portal-schema";

/** Story 19.3: the portal home's links and notice, inside a transaction. data/access/portal.ts decides who may. */

type Reader = Pick<Tx, "select">;

const linkFields = { id: portalLink.id, place: portalLink.place, name: portalLink.name, line: portalLink.line, url: portalLink.url, icon: portalLink.icon };

export function listPortalLinks(db: Reader): Promise<PortalLinkItem[]> {
  return db.select(linkFields).from(portalLink).orderBy(asc(portalLink.position), asc(portalLink.id));
}

export async function readPortalNotice(db: Reader): Promise<PortalNotice | null> {
  const [row] = await db.select({ title: portalNotice.title, line: portalNotice.line, lastDay: portalNotice.lastDay }).from(portalNotice).where(eq(portalNotice.id, 1));
  return row ?? null;
}

/** One ordering change at a time, so two admins can never give two links the same place in the order. */
const lockOrder = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('portal_link_order', 0))`);

async function nextPosition(tx: Tx, place: PortalPlace): Promise<number> {
  const [row] = await tx
    .select({ last: sql<number | null>`max(${portalLink.position})` })
    .from(portalLink)
    .where(eq(portalLink.place, place));
  return row?.last == null ? 0 : Number(row.last) + 1;
}

/** Adds a link (`id` null) or changes one; a new link, or one moved to another place, goes last. Null: it is gone. */
export async function savePortalLinkTx(tx: Tx, id: string | null, input: PortalLinkInput, userId: string): Promise<{ linkId: string; place: PortalPlace } | null> {
  await lockOrder(tx);
  if (id === null) {
    const linkId = uuidv7();
    await tx.insert(portalLink).values({ ...input, id: linkId, position: await nextPosition(tx, input.place), createdBy: userId, updatedBy: userId });
    return { linkId, place: input.place };
  }
  const [old] = await tx.select({ place: portalLink.place }).from(portalLink).where(eq(portalLink.id, id));
  if (!old) return null;
  const moved = old.place === input.place ? {} : { position: await nextPosition(tx, input.place) };
  await tx.update(portalLink).set({ ...input, ...moved, updatedBy: userId, updatedAt: new Date() }).where(eq(portalLink.id, id));
  return { linkId: id, place: input.place };
}

export async function deletePortalLinkTx(tx: Tx, id: string): Promise<boolean> {
  const gone = await tx.delete(portalLink).where(eq(portalLink.id, id)).returning({ id: portalLink.id });
  return gone.length > 0;
}

/** Swaps a link with its neighbour in the same place. At the end already: nothing changes. False: it is gone. */
export async function movePortalLinkTx(tx: Tx, id: string, direction: "up" | "down", userId: string): Promise<boolean> {
  await lockOrder(tx);
  const [link] = await tx.select({ place: portalLink.place }).from(portalLink).where(eq(portalLink.id, id));
  if (!link) return false;
  const rows = await tx.select({ id: portalLink.id }).from(portalLink).where(eq(portalLink.place, link.place)).orderBy(asc(portalLink.position), asc(portalLink.id));
  const ids = rows.map((r) => r.id);
  const from = ids.indexOf(id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= ids.length) return true;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  for (const [position, linkId] of ids.entries()) {
    await tx
      .update(portalLink)
      .set({ position, ...(linkId === id ? { updatedBy: userId, updatedAt: new Date() } : {}) })
      .where(eq(portalLink.id, linkId));
  }
  return true;
}

export async function savePortalNoticeTx(tx: Tx, input: PortalNoticeInput, userId: string): Promise<void> {
  const values = { ...input, updatedBy: userId, updatedAt: new Date() };
  await tx.insert(portalNotice).values({ id: 1, ...values }).onConflictDoUpdate({ target: portalNotice.id, set: values });
}

export async function removePortalNoticeTx(tx: Tx): Promise<boolean> {
  const gone = await tx.delete(portalNotice).returning({ id: portalNotice.id });
  return gone.length > 0;
}
