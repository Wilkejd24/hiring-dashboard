import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { churchDate } from "@/data/core/church-date";
import {
  boardsViewTx,
  editPostSchema,
  markOtherPostedTx,
  markOtherPostSchema,
  markPostedTx,
  markPostSchema,
  OTHER_BOARD,
  POST_NOT_FOUND,
  postIdSchema,
  postStatus,
  takeDownSchema,
  takeDownTx,
  undoPostTx,
  editPostTx,
  type BoardsView,
  type PostChange,
} from "@/data/hiring/board-posts";
import { roleIdSchema } from "@/data/hiring/roles";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Post to job boards through the data access layer (story 13.4, E13-REQ-31,
 * 34, 36). Everything needs `role.manage`; a refusal is recorded and changes
 * nothing. Audit details hold ids, the board key and dates: never a board
 * name or address.
 */

export type { BoardsView };

const invalid = <T>(error: Parameters<typeof fieldErrors>[0]) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/** E13-REQ-31, 36: the boards page's data. Event `job_boards.viewed` with counts only. */
export async function getBoards(actor: Actor | null, roleId: string, now: Date = new Date()): Promise<(BoardsView & { today: string }) | null> {
  return withAccess<(BoardsView & { today: string }) | null>(
    actor,
    {
      permission: "role.manage",
      action: "job_boards.viewed",
      record: { type: "role", id: roleIdSchema.safeParse(roleId).success ? roleId : undefined },
      details: (r) => {
        const live = r.posts.filter((p) => postStatus(p, r.today).kind === "posted").length;
        return { postCount: r.posts.length, liveCount: live };
      },
    },
    async (tx) => {
      const view = await boardsViewTx(tx, roleId);
      return view ? { ...view, today: churchDate(now) } : null;
    },
  );
}

async function write<T>(
  actor: Actor | null,
  action: string,
  record: { type: string; id?: string },
  run: (tx: Parameters<Parameters<typeof withAccess>[2]>[0], userId: string) => Promise<(PostChange & T) | null>,
  notFound: string,
): Promise<ActionResult<{ postId: string }>> {
  try {
    const done = await withAccess<(PostChange & T) | null>(
      actor,
      { permission: "role.manage", action, record: { type: "job_board_post", id: (r) => r.post.id }, details: (r) => ({ ...r.details }) },
      (tx, a) => run(tx, a.userId),
    );
    void record;
    return done ? ok({ postId: done.post.id }) : fail("not_found", notFound);
  } catch (error) {
    return hiringResult(error);
  }
}

/** E13-REQ-34: Mark as posted on a manual board. Event `board_post.marked`. */
export async function markPosted(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<{ postId: string }>> {
  const refused = await permissionFirst<{ postId: string }>(actor, "role.manage", "board_post.marked", { type: "role", id: roleIdSchema.safeParse(roleId).success ? roleId : undefined });
  if (refused) return refused;
  const parsed = markPostSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  return write(actor, "board_post.marked", { type: "job_board_post" }, (tx, userId) => markPostedTx(tx, roleId, userId, parsed.data), ROLE_NOT_FOUND);
}

/** E13-REQ-34: Mark as posted on an "Other board". Event `board_post.marked` (key `other`). */
export async function markOtherPosted(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<{ postId: string }>> {
  const refused = await permissionFirst<{ postId: string }>(actor, "role.manage", "board_post.marked", { type: "role", id: roleIdSchema.safeParse(roleId).success ? roleId : undefined });
  if (refused) return refused;
  const parsed = markOtherPostSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  return write(actor, "board_post.marked", { type: "job_board_post" }, (tx, userId) => markOtherPostedTx(tx, roleId, userId, parsed.data), ROLE_NOT_FOUND);
}

/** E13-REQ-34: Edit both dates. Event `board_post.changed`. */
export async function editPost(actor: Actor | null, postId: string, input: unknown): Promise<ActionResult<{ postId: string }>> {
  const refused = await permissionFirst<{ postId: string }>(actor, "role.manage", "board_post.changed", { type: "job_board_post", id: postId });
  if (refused) return refused;
  const parsed = editPostSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!postIdSchema.safeParse(postId).success) return fail("not_found", POST_NOT_FOUND);
  return write(actor, "board_post.changed", { type: "job_board_post", id: postId }, (tx) => editPostTx(tx, postId, parsed.data), POST_NOT_FOUND);
}

/** E13-REQ-34: Mark taken down. Event `board_post.taken_down`. */
export async function takeDownPost(actor: Actor | null, postId: string, input: unknown): Promise<ActionResult<{ postId: string }>> {
  const refused = await permissionFirst<{ postId: string }>(actor, "role.manage", "board_post.taken_down", { type: "job_board_post", id: postId });
  if (refused) return refused;
  const parsed = takeDownSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!postIdSchema.safeParse(postId).success) return fail("not_found", POST_NOT_FOUND);
  return write(actor, "board_post.taken_down", { type: "job_board_post", id: postId }, (tx) => takeDownTx(tx, postId, parsed.data), POST_NOT_FOUND);
}

/** E13-REQ-34: Undo. Event `board_post.undone`. */
export async function undoPost(actor: Actor | null, postId: string, expect?: "posted" | "taken_down"): Promise<ActionResult<{ postId: string }>> {
  const refused = await permissionFirst<{ postId: string }>(actor, "role.manage", "board_post.undone", { type: "job_board_post", id: postId });
  if (refused) return refused;
  if (!postIdSchema.safeParse(postId).success) return fail("not_found", POST_NOT_FOUND);
  return write(actor, "board_post.undone", { type: "job_board_post", id: postId }, (tx) => undoPostTx(tx, postId, expect), POST_NOT_FOUND);
}

export { OTHER_BOARD };
