import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { CHURCH } from "@/data/core/church";
import type { Tx } from "@/data/platform/db";
import { churchDate } from "@/data/core/church-date";
import { sourceLabel } from "./sources";
import { boardByKey, JOB_BOARDS, MANUAL_BOARDS } from "./job-boards";
import { SHORT_POSTS } from "./short-posts";
import { HiringInputError } from "./errors";
import { employmentTypeLabel, formatDate, formatPay, isListed, type RoleStatus } from "./model";
import { roleIdSchema } from "./roles";
import * as schema from "./schema";
import { addDays } from "./start-date";
import { postStatus } from "./board-post-status";

export { postStatus };
export { applyLink, richResultsUrl } from "./board-links";
export type { BoardPostStatus } from "./board-post-status";

/**
 * Story 13.4 (E13-REQ-32..34): the Post to job boards kit's data. Nothing is
 * posted to a board; a "mark" only records that a person did it and when it
 * ends. Every operation takes an open transaction and checks no permission:
 * staff reach them through `data/access/board-posts.ts`. Names and addresses of
 * "other" boards live here and never go into audit details.
 */

export const OTHER_BOARD = "other";
export const BOARD_NAME_MAX = 80;
export const BOARD_URL_MAX = 500;
export const POST_NOT_FOUND = "This post isn't available.";

const dayText = z
  .string({ error: "Enter a date." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Enter a date." })
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, { error: "Enter a date." });

const endsOn = z.preprocess((v) => (v === "" ? null : v), dayText.nullable().default(null));

const boardName = z
  .string({ error: "Enter the board's name." })
  .trim()
  .min(1, { error: "Enter the board's name." })
  .max(BOARD_NAME_MAX, { error: `Keep the name to ${BOARD_NAME_MAX} characters or fewer.` })
  .refine((t) => !t.includes("\u0000"), { error: "Remove the unusual character from the name." });

const URL_MESSAGE = "Enter a web address starting with https://.";
const boardUrl = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || null : v),
  z
    .string({ error: URL_MESSAGE })
    .max(BOARD_URL_MAX, { error: `Keep the address to ${BOARD_URL_MAX} characters or fewer.` })
    .refine(
      (u) => {
        try {
          const p = new URL(u);
          return p.protocol === "https:" && /^https:\/\//i.test(u) && !p.username && !p.password;
        } catch {
          return false;
        }
      },
      { error: URL_MESSAGE },
    )
    .nullable(),
);

const END_MESSAGE = "End date can't be before the posted date.";
const POSTED_MESSAGE = "Enter the date it was posted.";

const dates = {
  postedOn: dayText.refine(Boolean, { error: POSTED_MESSAGE }),
  endsOn,
};
function endsAfterPosted(v: { postedOn: string; endsOn: string | null }) {
  return v.endsOn === null || v.endsOn >= v.postedOn;
}

const manualKeys = MANUAL_BOARDS.map((b) => b.key) as [string, ...string[]];

/** E13-REQ-34: a manual board's mark. */
export const markPostSchema = z
  .object({ boardKey: z.enum(manualKeys, { error: "Pick a board." }), ...dates }, { error: "Check the highlighted fields." })
  .refine(endsAfterPosted, { path: ["endsOn"], error: END_MESSAGE });
/** E13-REQ-34: an "Other board" mark, with its own name and address. */
export const markOtherPostSchema = z
  .object({ boardName, boardUrl: boardUrl.default(null), ...dates }, { error: "Check the highlighted fields." })
  .refine(endsAfterPosted, { path: ["endsOn"], error: END_MESSAGE });
/** E13-REQ-34: Edit (both dates). */
export const editPostSchema = z.object(dates).refine(endsAfterPosted, { path: ["endsOn"], error: END_MESSAGE });
export const takeDownSchema = z.object({}).passthrough();
export const postIdSchema = z.uuid();

export type MarkPostInput = z.infer<typeof markPostSchema>;
export type MarkOtherPostInput = z.infer<typeof markOtherPostSchema>;
export type EditPostInput = z.infer<typeof editPostSchema>;

export type BoardPostRow = {
  id: string;
  boardKey: string;
  boardName: string | null;
  boardUrl: string | null;
  postedOn: string;
  endsOn: string | null;
  takenDownOn: string | null;
};

/** The role fields the kit copies: public fields only. */
export type BoardKitRole = {
  id: string;
  title: string;
  status: RoleStatus;
  listed: boolean;
  publicDescription: string;
  location: string;
  employmentType: string | null;
  pay: string | null;
  applyBy: string | null;
  /** The one line under the title on `/jobs`. */
  hook: string | null;
};

export type BoardsView = {
  role: BoardKitRole;
  posts: BoardPostRow[];
  /** Applications on the role per source label, archived included. */
  counts: Record<string, number>;
};

/** E13-REQ-31, 32: what the boards page shows. Null when the role is unknown. */
export async function boardsViewTx(tx: Tx, roleId: string): Promise<BoardsView | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [r] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId));
  if (!r) return null;
  const posts = await tx
    .select({
      id: schema.jobBoardPost.id,
      boardKey: schema.jobBoardPost.boardKey,
      boardName: schema.jobBoardPost.boardName,
      boardUrl: schema.jobBoardPost.boardUrl,
      postedOn: schema.jobBoardPost.postedOn,
      endsOn: schema.jobBoardPost.endsOn,
      takenDownOn: schema.jobBoardPost.takenDownOn,
    })
    .from(schema.jobBoardPost)
    .where(eq(schema.jobBoardPost.roleId, roleId))
    .orderBy(asc(schema.jobBoardPost.postedOn), asc(schema.jobBoardPost.id));
  const sourceRows = await tx
    .select({ source: schema.application.source, n: sql<number>`count(*)::int` })
    .from(schema.application)
    .where(eq(schema.application.roleId, roleId))
    .groupBy(schema.application.source);
  const bySource = new Map(sourceRows.map((s) => [s.source, s.n]));
  const counts: Record<string, number> = {};
  for (const b of [...JOB_BOARDS, ...SHORT_POSTS]) counts[b.key] = bySource.get(sourceLabel(b.key)) ?? 0;
  return {
    role: {
      id: r.id,
      title: r.title,
      status: r.status as RoleStatus,
      listed: isListed(r, churchDate(new Date())),
      publicDescription: r.publicDescription ?? "",
      location: r.location?.trim() || `${CHURCH.address.locality}, ${CHURCH.address.region}`,
      employmentType: employmentTypeLabel(r.employmentType),
      pay: formatPay({ min: r.payMin, max: r.payMax, unit: r.payUnit }),
      applyBy: formatDate(r.applyBy),
      hook: r.listingHook?.trim() || null,
    },
    posts,
    counts,
  };
}

/** What an audit event may carry: ids, key and dates; never a name or address. */
export type PostEventDetails = { roleId: string; postId: string; boardKey: string; postedOn: string; endsOn: string | null; takenDownOn: string | null };
const detailsOf = (roleId: string, p: BoardPostRow): PostEventDetails => ({ roleId, postId: p.id, boardKey: p.boardKey, postedOn: p.postedOn, endsOn: p.endsOn, takenDownOn: p.takenDownOn });
export type PostChange = { post: BoardPostRow; details: PostEventDetails };

const columns = {
  id: schema.jobBoardPost.id,
  boardKey: schema.jobBoardPost.boardKey,
  boardName: schema.jobBoardPost.boardName,
  boardUrl: schema.jobBoardPost.boardUrl,
  postedOn: schema.jobBoardPost.postedOn,
  endsOn: schema.jobBoardPost.endsOn,
  takenDownOn: schema.jobBoardPost.takenDownOn,
};

const UNLISTED_MESSAGE = "Open the role and take applications online to post it.";

/** Locks the role row (serialising marks) and checks it can be posted: it must be listed today. Null when the role is unknown. */
async function lockRoleExists(tx: Tx, roleId: string): Promise<boolean> {
  if (!roleIdSchema.safeParse(roleId).success) return false;
  const [r] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  if (!r) return false;
  if (!isListed(r, churchDate(new Date()))) throw new HiringInputError("not_listed", UNLISTED_MESSAGE);
  return true;
}

/** E13-REQ-34: records that a person posted the job on a manual board. A second live mark for the same board is refused. */
export async function markPostedTx(tx: Tx, roleId: string, userId: string, input: MarkPostInput): Promise<PostChange | null> {
  if (!(await lockRoleExists(tx, roleId))) return null;
  const [existing] = await tx
    .select({ id: schema.jobBoardPost.id })
    .from(schema.jobBoardPost)
    .where(and(eq(schema.jobBoardPost.roleId, roleId), eq(schema.jobBoardPost.boardKey, input.boardKey), isNull(schema.jobBoardPost.takenDownOn)));
  if (existing) throw new HiringInputError("already_marked", "This job is already marked as posted on this board.");
  const [post] = await tx
    .insert(schema.jobBoardPost)
    .values({ id: uuidv7(), roleId, boardKey: input.boardKey, postedOn: input.postedOn, endsOn: input.endsOn, createdBy: userId })
    .returning(columns);
  return { post, details: detailsOf(roleId, post) };
}

/** E13-REQ-34: an "Other board" mark: its own row, name and address kept. */
export async function markOtherPostedTx(tx: Tx, roleId: string, userId: string, input: MarkOtherPostInput): Promise<PostChange | null> {
  if (!(await lockRoleExists(tx, roleId))) return null;
  const [post] = await tx
    .insert(schema.jobBoardPost)
    .values({ id: uuidv7(), roleId, boardKey: OTHER_BOARD, boardName: input.boardName, boardUrl: input.boardUrl, postedOn: input.postedOn, endsOn: input.endsOn, createdBy: userId })
    .returning(columns);
  return { post, details: detailsOf(roleId, post) };
}

async function lockPost(tx: Tx, postId: string): Promise<(BoardPostRow & { roleId: string }) | null> {
  if (!postIdSchema.safeParse(postId).success) return null;
  const [row] = await tx
    .select({ ...columns, roleId: schema.jobBoardPost.roleId })
    .from(schema.jobBoardPost)
    .where(eq(schema.jobBoardPost.id, postId))
    .for("update");
  return row ?? null;
}

/** E13-REQ-34: Edit both dates. */
export async function editPostTx(tx: Tx, postId: string, input: EditPostInput): Promise<PostChange | null> {
  const before = await lockPost(tx, postId);
  if (!before) return null;
  if (before.takenDownOn) throw new HiringInputError("taken_down", "Undo the take-down before changing the dates.");
  const [post] = await tx
    .update(schema.jobBoardPost)
    .set({ postedOn: input.postedOn, endsOn: input.endsOn, updatedAt: new Date() })
    .where(eq(schema.jobBoardPost.id, postId))
    .returning(columns);
  return { post, details: detailsOf(before.roleId, post) };
}

/** E13-REQ-34: Mark taken down (a post already taken down stays as it is). */
export async function takeDownTx(tx: Tx, postId: string, _input: z.infer<typeof takeDownSchema>): Promise<PostChange | null> {
  const before = await lockPost(tx, postId);
  if (!before) return null;
  if (before.takenDownOn) throw new HiringInputError("already_taken_down", "This post is already marked as taken down.");
  const [post] = await tx
    .update(schema.jobBoardPost)
    .set({ takenDownOn: churchDate(new Date()) < before.postedOn ? before.postedOn : churchDate(new Date()), updatedAt: new Date() })
    .where(eq(schema.jobBoardPost.id, postId))
    .returning(columns);
  return { post, details: detailsOf(before.roleId, post) };
}

/** E13-REQ-34: Undo. On a posted row the mark is deleted; on a taken-down row `taken_down_on` is cleared. */
export async function undoPostTx(tx: Tx, postId: string, expect?: "posted" | "taken_down"): Promise<(PostChange & { deleted: boolean }) | null> {
  const before = await lockPost(tx, postId);
  if (!before) return null;
  if (expect && (expect === "taken_down") !== Boolean(before.takenDownOn)) throw new HiringInputError("changed", "This post changed. Reload the page and try again.");
  if (before.takenDownOn) {
    if (before.boardKey !== OTHER_BOARD) {
      const [live] = await tx
        .select({ id: schema.jobBoardPost.id })
        .from(schema.jobBoardPost)
        .where(and(eq(schema.jobBoardPost.roleId, before.roleId), eq(schema.jobBoardPost.boardKey, before.boardKey), isNull(schema.jobBoardPost.takenDownOn), ne(schema.jobBoardPost.id, postId)));
      if (live) throw new HiringInputError("already_marked", "This job is already marked as posted on this board again. Undo that post first.");
    }
    const [post] = await tx
      .update(schema.jobBoardPost)
      .set({ takenDownOn: null, updatedAt: new Date() })
      .where(eq(schema.jobBoardPost.id, postId))
      .returning(columns);
    return { post, details: detailsOf(before.roleId, post), deleted: false };
  }
  await tx.delete(schema.jobBoardPost).where(eq(schema.jobBoardPost.id, postId));
  return { post: before, details: detailsOf(before.roleId, before), deleted: true };
}

/** The default end date for a mark: the posted date plus the board's usual days, or null for a board with none. */
export function defaultEndsOn(boardKey: string, postedOn: string): string | null {
  const days = boardByKey(boardKey)?.postDays;
  return days ? addDays(postedOn, days) : null;
}
