import { fail, ok, type ActionResult } from "@/src/core/result";
import { errorFields } from "@/src/core/log";
import {
  claimRunTx,
  DRAFTED_ACTION,
  failRunTx,
  postsStateTx,
  saveEditTx,
  saveRunTx,
  type PostsState,
  type PublicPage,
  type RunKind,
  type Skip,
} from "@/src/hiring/role-posts";
import { amountsMatch, moneyAmounts, otherSchema, writtenSchema, writtenTexts } from "@/src/hiring/role-posts-check";
import { OTHER_REQUEST_MAX, PIECE_TEXT_MAX, POST_PIECES, type PostPiece, type WrittenPosts } from "@/src/hiring/role-posts-model";
import { roleIdSchema } from "@/src/hiring/roles";
import { runAfterResponse } from "@/src/http/after-response";
import { AiDraftError, aiPostsAvailable, getAiPostsService } from "@/src/platform/ai";
import { getDb } from "@/src/platform/db";
import { withAccess, type Actor, type UserActor } from "./index";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * The AI-written posting kit and posts through the data access layer. Needs
 * `role.manage`; a limited role is enforced by the `role_posts` record type.
 * The model is given the public job page only. Audit details hold the role id,
 * a kind and a piece name: never a text.
 */

export { aiPostsAvailable };
export type { PostsState };

export const POSTS_FAILED = "The writing didn't work. The text below is still good to use; try again later.";
export const POSTS_WRONG_PAY = "The draft stated a different pay than the role's, so it wasn't used.";
export const POSTS_LIMIT = "That's enough writing for now. Try again later.";
const EDIT_TOO_LONG = `Keep it to ${PIECE_TEXT_MAX.toLocaleString("en-US")} characters or fewer.`;

/** After a response, Workers give a task about 30 seconds. */
export const AFTER_TIMEOUT_MS = 25_000;
export const REQUEST_TIMEOUT_MS = 60_000;

const record = (roleId: string) => ({ type: "role_posts", id: roleIdSchema.safeParse(roleId).success ? roleId : undefined });

/** The stored texts and the public fields, for the boards page (which has checked `role.manage` and recorded the view). */
export async function getRolePosts(actor: Actor | null, roleId: string): Promise<PostsState | null> {
  if (await permissionFirst(actor, "role.manage", "role_posts.viewed", record(roleId))) return null;
  return getDb().transaction((tx) => postsStateTx(tx, roleId));
}

export type RunResult = { wrote: boolean; skip?: Skip };

/** The checked answer, or a safe code for why it can't be used. */
async function ask(page: PublicPage, kind: RunKind, previous: WrittenPosts | null, timeoutMs: number): Promise<WrittenPosts> {
  const service = getAiPostsService();
  if (!service) throw new AiDraftError("no_key");
  const allowed = [...page.payAmounts, ...moneyAmounts(page.input.description)];
  const parse = (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      throw new AiDraftError("bad_json");
    }
  };
  // "Write something else" needs no rewrite of the rest.
  if (kind.mode === "other" && previous) {
    const parsed = otherSchema.safeParse(parse(await service.writeOther(page.input, kind.request, timeoutMs)));
    if (!parsed.success) throw new AiDraftError("bad_draft");
    if (!amountsMatch([parsed.data.text], allowed)) throw new AiDraftError("wrong_pay");
    return { ...previous, extra: { request: kind.request, text: parsed.data.text, hash: page.hash } };
  }
  if (kind.mode === "again" && kind.piece === "extra" && previous?.extra) {
    return ask(page, { mode: "other", request: previous.extra.request }, previous, timeoutMs);
  }
  const parsed = writtenSchema.safeParse(parse(await service.writePosts(page.input, timeoutMs)));
  if (!parsed.success) throw new AiDraftError("bad_draft");
  if (!amountsMatch(writtenTexts(parsed.data), allowed)) throw new AiDraftError("wrong_pay");
  const fresh: WrittenPosts = { ...parsed.data, extra: previous?.extra ?? null };
  if (kind.mode === "other") return ask(page, kind, fresh, timeoutMs);
  return fresh;
}

/** "Write again" on one piece keeps the others' words, when those are still current. */
function mergeAgain(piece: PostPiece, previous: WrittenPosts, fresh: WrittenPosts): WrittenPosts {
  if (piece === "kit") return { ...previous, opening: fresh.opening, church: fresh.church, duties: fresh.duties, lookingFor: fresh.lookingFor, titleSuggestion: fresh.titleSuggestion };
  if (piece === "summary") return { ...previous, summary: fresh.summary };
  if (piece === "facebook") return { ...previous, social: fresh.social };
  if (piece === "email") return { ...previous, email: fresh.email };
  if (piece === "bulletin") return { ...previous, bulletin: fresh.bulletin };
  return { ...previous, extra: fresh.extra };
}

/**
 * One run: claim in a transaction (event `role_posts.drafted`), call the API
 * with no connection held, save. `skip` says why nothing was due. Failures
 * keep what was there and back off.
 */
export async function writeRolePosts(actor: Actor | null, roleId: string, kind: RunKind, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<ActionResult<RunResult>> {
  const refused = await permissionFirst<RunResult>(actor, "role.manage", DRAFTED_ACTION, record(roleId));
  if (refused) return refused;
  if (!aiPostsAvailable()) return fail("unavailable", "AI writing isn't set up.");
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  if (kind.mode === "other") {
    const request = kind.request.replace(/\s+/g, " ").trim();
    if (!request) return fail("invalid_input", "Say what you'd like written.");
    if (request.length > OTHER_REQUEST_MAX) return fail("invalid_input", `Keep it to ${OTHER_REQUEST_MAX} characters or fewer.`);
    kind = { mode: "other", request };
  }
  if (kind.mode === "again" && !POST_PIECES.includes(kind.piece)) return fail("invalid_input", "Pick a post.");
  let skip: Skip | undefined;
  let claim: { page: PublicPage; userId: string } | null;
  try {
    claim = await withAccess<{ page: PublicPage; userId: string } | null>(
      actor,
      { permission: "role.manage", action: DRAFTED_ACTION, record: { type: "role_posts", id: roleId }, details: () => ({ roleId, kind: kind.mode }) },
      async (tx, a) => {
        const claimed = await claimRunTx(tx, roleId, a.userId, kind, new Date());
        if (claimed && "skip" in claimed) skip = claimed.skip;
        return claimed && "page" in claimed ? { page: claimed.page, userId: a.userId } : null;
      },
    );
  } catch (error) {
    return hiringResult(error);
  }
  if (!claim) {
    if (!skip) return fail("not_found", ROLE_NOT_FOUND);
    if (skip === "role_limit" || skip === "person_limit") return fail("rate_limited", POSTS_LIMIT);
    return ok({ wrote: false, skip });
  }
  const { page, userId } = claim;
  try {
    const before = await getDb().transaction((tx) => postsStateTx(tx, roleId));
    const previous = before?.row?.written ?? null;
    let written = await ask(page, kind, previous, timeoutMs);
    if (kind.mode === "again" && previous && before?.row?.writtenHash === page.hash) written = mergeAgain(kind.piece, previous, written);
    const saved = await getDb().transaction((tx) => saveRunTx(tx, roleId, userId, page.hash, kind, written, new Date()));
    return saved ? ok({ wrote: true }) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    const code = error instanceof AiDraftError ? error.code : "unknown";
    console.error("role_posts.draft_failed", error instanceof AiDraftError ? { code } : errorFields(error));
    // A failed one-off request says nothing about the job page's own text, so it doesn't back that off.
    await getDb().transaction((tx) => failRunTx(tx, roleId, kind.mode === "other" ? null : page.hash, new Date()));
    return fail("ai_failed", code === "wrong_pay" ? POSTS_WRONG_PAY : POSTS_FAILED);
  }
}

/**
 * After a role is opened, or its public job page saved: writes after the
 * response, so the save is never slower and never fails because of this.
 */
export function scheduleRolePosts(actor: UserActor, roleId: string, settle: boolean): void {
  try {
    if (!aiPostsAvailable()) return;
    runAfterResponse(async () => {
      try {
        await writeRolePosts(actor, roleId, { mode: "auto", settle }, AFTER_TIMEOUT_MS);
      } catch (error) {
        console.error("role_posts.schedule_failed", errorFields(error));
      }
    });
  } catch (error) {
    console.error("role_posts.schedule_failed", errorFields(error));
  }
}

/** A person's own text for a piece; null goes back to the written one. Event `role_posts.edited`. */
export async function saveRolePostText(actor: Actor | null, roleId: string, piece: PostPiece, text: string | null): Promise<ActionResult<null>> {
  const refused = await permissionFirst<null>(actor, "role.manage", "role_posts.edited", record(roleId));
  if (refused) return refused;
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  if (!POST_PIECES.includes(piece)) return fail("invalid_input", "Pick a post.");
  const clean = text === null ? null : String(text).replace(/\r\n/g, "\n").replace(/\u0000/g, "").trim();
  if (clean !== null && !clean) return fail("invalid_input", "Write something first.");
  if (clean !== null && clean.length > PIECE_TEXT_MAX) return fail("invalid_input", EDIT_TOO_LONG);
  try {
    const done = await withAccess<{ done: true } | null>(
      actor,
      { permission: "role.manage", action: "role_posts.edited", record: { type: "role_posts", id: roleId }, details: () => ({ roleId, piece, reverted: clean === null }) },
      async (tx, a) => ((await saveEditTx(tx, roleId, a.userId, piece, clean, new Date())) ? { done: true } : null),
    );
    return done ? ok(null) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
