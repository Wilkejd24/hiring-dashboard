import { eq, sql } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { fieldErrors } from "@/src/core/errors";
import { deletePortalLinkTx, listPortalLinks, movePortalLinkTx, readPortalNotice, removePortalNoticeTx, savePortalLinkTx, savePortalNoticeTx } from "@/src/core/portal";
import { httpsAddress, portalLinkSchema, portalNoticeSchema, type PortalLinkItem, type PortalNotice } from "@/src/core/portal-model";
import { portalNotice } from "@/src/core/schema";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { getDb } from "@/src/platform/db";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * The portal home's links and pinned notice (story 19.3). Everyone signed in reads them, so reading needs no
 * permission and records nothing. Every change needs `portal.manage` and is recorded, with ids and enum values only.
 */

export type Portal = { links: PortalLinkItem[]; notice: PortalNotice | null };

export const LINK_GONE = "This link isn't there any more. Reload the page.";
export const NOTICE_PAST = "Choose today or a later day.";
const PERMISSION = "portal.manage" as const;

/** What Home shows the signed-in person: no notice past its last day, and no address that is not `https`. */
export async function readPortal(actor: UserActor, now: Date = new Date()): Promise<Portal & { timeOff: boolean; /** The approver or the backup: everyone's time off is theirs to see. */ timeOffDecides: boolean }> {
  const db = getDb();
  const [links, [row]] = await Promise.all([
    listPortalLinks(db),
    // Whether time off is set up (epic 24), and whether this person answers it, come with the notice, so Home asks nothing
    // more until it is.
    db
      .select({ timeOff: sql<boolean>`exists (select 1 from time_off_settings)`, decides: sql<boolean>`exists (select 1 from time_off_settings where ${actor.userId}::uuid in (approver_id, backup_id))`, title: portalNotice.title, line: portalNotice.line, lastDay: portalNotice.lastDay })
      .from(sql`(select 1) as home`)
      .leftJoin(portalNotice, eq(portalNotice.id, 1)),
  ]);
  const notice = row?.title ? { title: row.title, line: row.line ?? "", lastDay: row.lastDay } : null;
  return {
    timeOff: row?.timeOff === true,
    timeOffDecides: row?.decides === true,
    links: links.filter((l) => httpsAddress(l.url) !== null),
    notice: notice && (!notice.lastDay || notice.lastDay >= churchDate(now)) ? notice : null,
  };
}

/** Settings → Home page: every link and the notice as saved, past or not. */
export async function getPortalSettings(actor: Actor | null): Promise<Portal> {
  await assertAccess(actor, { permission: PERMISSION, action: "portal.viewed", record: { type: "portal_link" } });
  const db = getDb();
  const [links, notice] = await Promise.all([listPortalLinks(db), readPortalNotice(db)]);
  return { links, notice };
}

/** The permission is checked before the input, so a refusal is recorded whatever was sent. */
async function refusal<T>(actor: Actor | null, action: string, type: string): Promise<ActionResult<T> | null> {
  try {
    await assertAccess(actor, { permission: PERMISSION, action, record: { type } });
    return null;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    throw error;
  }
}

const isId = (id: unknown) => z.uuid().safeParse(id).success;
const invalid = <T>(error: z.ZodError) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

export async function savePortalLink(actor: Actor | null, id: string | null, raw: unknown): Promise<ActionResult<{ linkId: string }>> {
  const refused = await refusal<{ linkId: string }>(actor, "portal_link.saved", "portal_link");
  if (refused) return refused;
  if (id !== null && !isId(id)) return fail("not_found", LINK_GONE);
  const parsed = portalLinkSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const saved = await withAccess<{ linkId: string; place: string } | null>(
    actor,
    { permission: PERMISSION, action: "portal_link.saved", record: { type: "portal_link", id: (r) => r.linkId }, details: (r) => ({ place: r.place, added: id === null }) },
    (tx, a) => savePortalLinkTx(tx, id, parsed.data, a.userId),
  );
  return saved ? ok({ linkId: saved.linkId }) : fail("not_found", LINK_GONE);
}

export async function deletePortalLink(actor: Actor | null, id: string): Promise<ActionResult<{ linkId: string }>> {
  const refused = await refusal<{ linkId: string }>(actor, "portal_link.removed", "portal_link");
  if (refused) return refused;
  if (!isId(id)) return fail("not_found", LINK_GONE);
  const gone = await withAccess<{ linkId: string } | null>(actor, { permission: PERMISSION, action: "portal_link.removed", record: { type: "portal_link", id } }, async (tx) =>
    (await deletePortalLinkTx(tx, id)) ? { linkId: id } : null,
  );
  return gone ? ok(gone) : fail("not_found", LINK_GONE);
}

export async function movePortalLink(actor: Actor | null, id: string, direction: "up" | "down"): Promise<ActionResult<{ linkId: string }>> {
  const refused = await refusal<{ linkId: string }>(actor, "portal_link.moved", "portal_link");
  if (refused) return refused;
  if (!isId(id) || (direction !== "up" && direction !== "down")) return fail("not_found", LINK_GONE);
  const moved = await withAccess<{ linkId: string } | null>(
    actor,
    { permission: PERMISSION, action: "portal_link.moved", record: { type: "portal_link", id }, details: { direction } },
    async (tx, a) => ((await movePortalLinkTx(tx, id, direction, a.userId)) ? { linkId: id } : null),
  );
  return moved ? ok(moved) : fail("not_found", LINK_GONE);
}

export async function savePortalNotice(actor: Actor | null, raw: unknown, now: Date = new Date()): Promise<ActionResult<{ saved: true }>> {
  const refused = await refusal<{ saved: true }>(actor, "portal_notice.saved", "portal_notice");
  if (refused) return refused;
  const parsed = portalNoticeSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.lastDay && parsed.data.lastDay < churchDate(now)) return fail("invalid_input", "Check the highlighted fields.", { lastDay: NOTICE_PAST });
  return ok(
    await withAccess<{ saved: true }>(actor, { permission: PERMISSION, action: "portal_notice.saved", record: { type: "portal_notice" } }, async (tx, a) => {
      await savePortalNoticeTx(tx, parsed.data, a.userId);
      return { saved: true };
    }),
  );
}

export async function removePortalNotice(actor: Actor | null): Promise<ActionResult<{ removed: true }>> {
  const refused = await refusal<{ removed: true }>(actor, "portal_notice.removed", "portal_notice");
  if (refused) return refused;
  const gone = await withAccess<{ removed: true } | null>(actor, { permission: PERMISSION, action: "portal_notice.removed", record: { type: "portal_notice" } }, async (tx) =>
    (await removePortalNoticeTx(tx)) ? { removed: true } : null,
  );
  return gone ? ok(gone) : fail("not_found", "There is no notice to remove.");
}
