"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import { editPost, markOtherPosted, markPosted, takeDownPost, undoPost } from "@/src/access/board-posts";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { saveRolePostText } from "@/src/access/role-posts";
import type { PostPiece } from "@/src/hiring/role-posts-model";
import { requireStaffSession } from "@/src/identity/session";

const FAILED = "Couldn't save. Check your connection and try again.";

async function run(name: string, doIt: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<{ postId: string }>>): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await doIt(actor);
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok(null);
  } catch (error) {
    console.error(`board_post.${name}_failed`, errorFields(error));
    return fail("save_failed", FAILED);
  }
}

/** E13-REQ-34: Mark as posted on a manual board. */
export async function markPostedAction(roleId: string, input: { boardKey: string; postedOn: string; endsOn: string }): Promise<ActionResult<null>> {
  return run("mark", (a) => markPosted(a, roleId, input));
}

/** E13-REQ-34: Mark as posted on an "Other board". */
export async function markOtherPostedAction(roleId: string, input: { boardName: string; boardUrl: string; postedOn: string; endsOn: string }): Promise<ActionResult<null>> {
  return run("mark_other", (a) => markOtherPosted(a, roleId, input));
}

export async function editPostAction(postId: string, input: { postedOn: string; endsOn: string }): Promise<ActionResult<null>> {
  return run("edit", (a) => editPost(a, postId, input));
}

export async function takeDownPostAction(postId: string): Promise<ActionResult<null>> {
  return run("take_down", (a) => takeDownPost(a, postId, {}));
}

export async function undoPostAction(postId: string, expect: "posted" | "taken_down"): Promise<ActionResult<null>> {
  return run("undo", (a) => undoPost(a, postId, expect));
}

/** A person's own text for one piece of the posting kit; null goes back to the written one. */
export async function savePostTextAction(roleId: string, piece: PostPiece, text: string | null): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveRolePostText(actor, roleId, piece, text);
    if (result.ok) revalidatePath(`/roles/${roleId}/boards`);
    return result;
  } catch (error) {
    console.error("role_posts.save_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}
