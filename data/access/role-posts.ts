import { fail, ok, type ActionResult } from "@/data/core/result";
import { errorFields } from "@/data/core/log";
import {
  CHURCH_SHORT_NAME,
  claimRunTx,
  DRAFTED_ACTION,
  dueRolesTx,
  failRunTx,
  postsStateTx,
  saveEditTx,
  saveRunTx,
  type PostsState,
  type PublicPage,
  type RunKind,
  type Skip,
} from "@/data/hiring/role-posts";
import { checkDraft, mergeDrafts, missInExtra, otherSchema, pieceFields, type Draft, type Miss, type Source } from "@/data/hiring/role-posts-check";
import { OTHER_REQUEST_MAX, PIECE_TEXT_MAX, POST_PIECES, WRITTEN_PIECES, type PostPiece, type WrittenPiece, type WrittenPosts } from "@/data/hiring/role-posts-model";
import { roleIdSchema } from "@/data/hiring/roles";
import { runAfterResponse } from "@/data/http/after-response";
import { AiDraftError } from "@/data/platform/ai";
import { aiPostsAvailable, getAiPostsService } from "@/data/platform/ai-job-posts";
import { getDb } from "@/data/platform/db";
import { markPublicPagesChanged } from "@/data/platform/public-version";
import { POSTS_WRITE_ACTOR, recordSystemEvent, withAccess, type Actor, type UserActor } from "./index";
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

/** Less than this left is not worth a second call. */
const RETRY_MIN_MS = 8_000;

type Call<T> = (timeoutMs: number, problem?: string, first?: T) => Promise<string>;

const parse = (answer: string): unknown => {
  try {
    return JSON.parse(answer);
  } catch {
    return null;
  }
};

/**
 * One answer checked, and on a miss one more with the reasons. With no time or
 * no second answer, a background run gives up (the boards page will try) and
 * the page's own run keeps what was right the first time.
 */
async function checked<T>(call: Call<T>, read: (answer: unknown) => T, problem: (result: T) => string | undefined, merge: (first: T, second: T) => T, timeoutMs: number, background: boolean): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  const first = read(parse(await call(timeoutMs)));
  const reason = problem(first);
  if (!reason) return first;
  const left = deadline - Date.now();
  if (left < RETRY_MIN_MS) {
    if (background) throw new AiDraftError("out_of_time");
    return first;
  }
  try {
    return merge(first, read(parse(await call(left, reason, first))));
  } catch (error) {
    if (background) throw error;
    return first;
  }
}

const BAD_SHAPE: Miss = { code: "bad_draft", reason: "The answer didn't match the format. Fill every field." };

/** The checked answer, or a safe code for why it can't be used. */
async function ask(page: PublicPage, kind: RunKind, previous: WrittenPosts | null, timeoutMs: number, background: boolean): Promise<WrittenPosts> {
  const service = getAiPostsService();
  if (!service) throw new AiDraftError("no_key");
  const { title, church, town, location, jobType, hook, description } = page.input;
  const source: Source = {
    page: [title, church, town, location, jobType, hook, description].filter(Boolean).join("\n"),
    payAmounts: page.payAmounts,
    church: [church, CHURCH_SHORT_NAME],
    card: { title, town },
  };
  // "Write something else" needs no rewrite of the rest.
  if (kind.mode === "other" && previous) {
    const answer = await checked<{ text: string } | Miss>(
      (ms, problem) => service.writeOther(page.input, kind.request, ms, problem),
      (raw) => {
        const parsed = otherSchema.safeParse(raw);
        return parsed.success ? (missInExtra(parsed.data.text, source, kind.request) ?? parsed.data) : BAD_SHAPE;
      },
      (result) => ("reason" in result ? result.reason : undefined),
      (_first, second) => second,
      timeoutMs,
      background,
    );
    if ("reason" in answer) throw refused(answer);
    return { ...previous, extra: { request: kind.request, text: answer.text, hash: page.hash } };
  }
  if (kind.mode === "again" && kind.piece === "extra" && previous?.extra) {
    return ask(page, { mode: "other", request: previous.extra.request }, previous, timeoutMs, background);
  }
  const started = Date.now();
  const draft = await checked<Draft>(
    (ms, problem, first) => service.writePosts(page.input, ms, problem && first ? { problem, fields: pieceFields([...first.misses.keys()]) } : undefined),
    (raw) => checkDraft(raw, source),
    (d) => [...d.misses.values()].map((m) => m.reason).join(" ") || undefined,
    mergeDrafts,
    timeoutMs,
    background,
  );
  const misses = [...draft.misses.values()];
  const wrongPay = misses.find((m) => m.code === "wrong_pay");
  // Nothing usable, or not the one piece that was asked for.
  if (misses.length === WRITTEN_PIECES.length) throw refused(wrongPay ?? misses[0]);
  const wanted = kind.mode === "again" && kind.piece !== "extra" ? draft.misses.get(kind.piece as WrittenPiece) : undefined;
  if (wanted) throw refused(wanted);
  // Names and codes only: a reason can quote the draft.
  if (misses.length) console.error("role_posts.pieces_refused", [...draft.misses].map(([piece, m]) => ({ piece, code: m.code })));
  const fresh: WrittenPosts = { ...draft.written, missing: [...draft.misses.keys()], extra: previous?.extra ?? null };
  if (kind.mode === "other") return ask(page, kind, fresh, Math.max(RETRY_MIN_MS, timeoutMs - (Date.now() - started)), background);
  return fresh;
}

function refused(miss: Miss): AiDraftError {
  console.error("role_posts.draft_refused", { code: miss.code });
  return new AiDraftError(miss.code);
}

/** "Write again" on one piece keeps the others' words, when those are still current. */
function mergeAgain(piece: PostPiece, previous: WrittenPosts, fresh: WrittenPosts): WrittenPosts {
  const kept = { ...previous, missing: previous.missing?.filter((p) => p !== piece) };
  if (piece === "kit") return { ...kept, opening: fresh.opening, church: fresh.church, duties: fresh.duties, lookingFor: fresh.lookingFor, titleSuggestion: fresh.titleSuggestion };
  if (piece === "summary") return { ...kept, summary: fresh.summary };
  if (piece === "facebook") return { ...kept, facebook: fresh.facebook, facebookAsk: fresh.facebookAsk };
  if (piece === "instagram") return { ...kept, instagram: fresh.instagram, instagramAsk: fresh.instagramAsk };
  if (piece === "linkedin") return { ...kept, linkedin: fresh.linkedin, linkedinAsk: fresh.linkedinAsk };
  if (piece === "email") return { ...kept, emailSubject: fresh.emailSubject, email: fresh.email, emailAsk: fresh.emailAsk };
  if (piece === "bulletin") return { ...kept, bulletin: fresh.bulletin };
  return { ...kept, extra: fresh.extra };
}

/**
 * One run: claim in a transaction (event `role_posts.drafted`), call the API
 * with no connection held, save. `skip` says why nothing was due. Failures
 * keep what was there. A failure from the boards page, or a refused draft, backs
 * off; a `background` run (after a save) that fails any other way doesn't.
 */
export async function writeRolePosts(actor: Actor | null, roleId: string, kind: RunKind, { background = false } = {}): Promise<ActionResult<RunResult>> {
  const timeoutMs = background ? AFTER_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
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
  return finishRun(roleId, kind, claim, timeoutMs, background);
}

/** The claimed run: the call, then the save, or the failure's mark. */
async function finishRun(roleId: string, kind: RunKind, { page, userId }: { page: PublicPage; userId: string | null }, timeoutMs: number, background: boolean): Promise<ActionResult<RunResult>> {
  try {
    const before = await getDb().transaction((tx) => postsStateTx(tx, roleId));
    const previous = before?.row?.written ?? null;
    let written = await ask(page, kind, previous, timeoutMs, background);
    if (kind.mode === "again" && previous && before?.row?.writtenHash === page.hash) written = mergeAgain(kind.piece, previous, written);
    const saved = await getDb().transaction((tx) => saveRunTx(tx, roleId, userId, page.hash, kind, written, new Date()));
    // The public pages show the written line under a title, and this can run after the save's response or from the tick.
    if (saved) await markPublicPagesChanged();
    return saved ? ok({ wrote: true }) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    const code = error instanceof AiDraftError ? error.code : "unknown";
    console.error("role_posts.draft_failed", { code, ...errorFields(error) });
    // A failed one-off request says nothing about the job page's own text. In the background only a refused
    // draft backs off: a timeout or a passing fault there leaves the boards page free to try.
    const rejected = code === "bad_draft" || code === "wrong_pay";
    await getDb().transaction((tx) => failRunTx(tx, roleId, kind.mode === "other" || (background && !rejected) ? null : page.hash, new Date()));
    return fail("ai_failed", code === "wrong_pay" ? POSTS_WRONG_PAY : POSTS_FAILED);
  }
}

/** Roles the scheduled run writes in one tick, one after the other. */
export const ROLES_PER_TICK = 2;

/**
 * The 15-minute tick's run: writes listed roles whose text is missing or out of
 * date, with no signed-in person, so nobody has to open a page. The same claim,
 * backoff, wait after a recent run and daily limit per role as `writeRolePosts`;
 * each claim is a system `role_posts.drafted` event.
 */
export async function writeDueRolePosts(now: Date = new Date()): Promise<{ wrote: number; failed: number }> {
  const counts = { wrote: 0, failed: 0 };
  if (!aiPostsAvailable()) return counts;
  const kind: RunKind = { mode: "auto", settle: true };
  for (const roleId of await getDb().transaction((tx) => dueRolesTx(tx, now))) {
    if (counts.wrote + counts.failed >= ROLES_PER_TICK) break;
    const claim = await getDb().transaction(async (tx) => {
      const claimed = await claimRunTx(tx, roleId, null, kind, new Date());
      if (!claimed || !("page" in claimed)) return null;
      await recordSystemEvent(tx, POSTS_WRITE_ACTOR, { action: DRAFTED_ACTION, record: { type: "role_posts", id: roleId }, details: { roleId, kind: kind.mode } });
      return { page: claimed.page, userId: null };
    });
    if (!claim) continue;
    const result = await finishRun(roleId, kind, claim, REQUEST_TIMEOUT_MS, false);
    counts[result.ok ? "wrote" : "failed"] += 1;
  }
  return counts;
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
        await writeRolePosts(actor, roleId, { mode: "auto", settle }, { background: true });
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
