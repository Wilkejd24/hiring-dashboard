import { createHash } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import { CHURCH } from "@/data/core/church";
import { auditEvent } from "@/data/core/schema";
import type { PostsInput } from "@/data/platform/ai-job-posts";
import type { Tx } from "@/data/platform/db";
import { employmentTypeLabel, formatDate, formatPay, isListed } from "./model";
import type { PostEdits, PostPiece, WrittenPosts } from "./role-posts-model";
import * as schema from "./schema";

/**
 * The stored posting kit and posts: when a run is due, the claim that makes two
 * saves or tabs one call, and saving what came back. Every operation takes an
 * open transaction and checks no permission: staff reach them through
 * `data/access/role-posts.ts`.
 */

/** Bump to have every role written again after a prompt change. */
const PROMPT_VERSION = 6;
/** A run that never came back frees its claim after this. */
export const CLAIM_MS = 90_000;
/** After a failure, automatic runs for the same content wait this long. */
export const BACKOFF_MS = 60 * 60_000;
/** Runs per role per church day. */
export const RUNS_PER_ROLE_PER_DAY = 12;
/** Runs one person can start in an hour, across roles. */
export const RUNS_PER_PERSON_PER_HOUR = 30;
/** A save right after a run waits: the boards page writes it when opened. */
export const SETTLE_MS = 10 * 60_000;
export const DRAFTED_ACTION = "role_posts.drafted";

/** `CHURCH.name` without the legal suffix, as pages say it. */
export const CHURCH_SHORT_NAME = CHURCH.name.replace(/ - RCA$/, "");

type RoleRow = typeof schema.role.$inferSelect;
export type PostsRow = typeof schema.rolePosts.$inferSelect;

export type PublicPage = {
  input: PostsInput;
  hash: string;
  /** As the job page shows them. */
  pay: string | null;
  applyBy: string | null;
  /** Dollar amounts a draft may state: the role's pay, and any the job page states. */
  payAmounts: number[];
  listed: boolean;
};

/** The public fields of a role: the only thing the model is given. */
export function publicPage(r: RoleRow): PublicPage {
  const input: PostsInput = {
    title: r.title,
    church: CHURCH_SHORT_NAME,
    town: CHURCH.address.locality,
    location: r.location?.trim() || `${CHURCH.address.locality}, ${CHURCH.address.region}`,
    jobType: employmentTypeLabel(r.employmentType),
    hook: r.listingHook?.trim() || null,
    description: (r.publicDescription ?? "").trim(),
  };
  const hash = createHash("sha256")
    .update(JSON.stringify([PROMPT_VERSION, input, r.payMin, r.payMax, r.payUnit, r.applyBy]))
    .digest("hex");
  return {
    input,
    hash,
    pay: formatPay({ min: r.payMin, max: r.payMax, unit: r.payUnit }),
    applyBy: formatDate(r.applyBy),
    payAmounts: [r.payMin, r.payMax].filter((n): n is number => n !== null),
    listed: isListed(r, churchDate(new Date())) && input.description !== "",
  };
}

export type PostsState = {
  page: PublicPage;
  row: PostsRow | null;
};

export async function postsStateTx(tx: Tx, roleId: string): Promise<PostsState | null> {
  const [r] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId));
  if (!r) return null;
  const [row] = await tx.select().from(schema.rolePosts).where(eq(schema.rolePosts.roleId, roleId));
  return { page: publicPage(r), row: row ?? null };
}

export type RunKind =
  /** Runs only when the public content has no text yet. `settle`: a save, which waits out a recent run. */
  | { mode: "auto"; settle: boolean }
  | { mode: "again"; piece: PostPiece }
  | { mode: "other"; request: string };

export type Skip = "not_listed" | "current" | "busy" | "backing_off" | "settling" | "role_limit" | "person_limit";

/**
 * Locks the role, decides whether a run is due, and claims it. The claim and
 * the daily count are written before the call, so a run that dies still counts.
 */
export async function claimRunTx(tx: Tx, roleId: string, userId: string | null, kind: RunKind, now: Date): Promise<{ page: PublicPage } | { skip: Skip } | null> {
  const [r] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  if (!r) return null;
  const page = publicPage(r);
  if (!page.listed) return { skip: "not_listed" };
  await tx.insert(schema.rolePosts).values({ roleId }).onConflictDoNothing();
  const [row] = await tx.select().from(schema.rolePosts).where(eq(schema.rolePosts.roleId, roleId)).for("update");
  const since = (d: Date | null) => (d ? now.getTime() - d.getTime() : Infinity);
  if (since(row.claimedAt) < CLAIM_MS) return { skip: "busy" };
  if (kind.mode === "auto") {
    if (row.writtenHash === page.hash) return { skip: "current" };
    if (row.failedHash === page.hash && since(row.failedAt) < BACKOFF_MS) return { skip: "backing_off" };
    if (kind.settle && since(row.writtenAt) < SETTLE_MS) return { skip: "settling" };
  }
  const today = churchDate(now);
  const runs = row.runsOn === today ? row.runs : 0;
  if (runs >= RUNS_PER_ROLE_PER_DAY) return { skip: "role_limit" };
  // The scheduled run is no person: only the role's daily limit applies to it.
  if (userId !== null) {
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(auditEvent)
      .where(and(eq(auditEvent.actorUserId, userId), eq(auditEvent.action, DRAFTED_ACTION), eq(auditEvent.outcome, "allowed"), gte(auditEvent.occurredAt, new Date(now.getTime() - 3_600_000))));
    if (n >= RUNS_PER_PERSON_PER_HOUR) return { skip: "person_limit" };
  }
  await tx.update(schema.rolePosts).set({ claimedAt: now, claimedHash: page.hash, runsOn: today, runs: runs + 1 }).where(eq(schema.rolePosts.roleId, roleId));
  return { page };
}

/** Saves a successful run. A person's edits stay, except on the piece they asked to have written again. */
export async function saveRunTx(tx: Tx, roleId: string, userId: string | null, hash: string, kind: RunKind, written: WrittenPosts, now: Date): Promise<boolean> {
  const [row] = await tx.select().from(schema.rolePosts).where(eq(schema.rolePosts.roleId, roleId)).for("update");
  if (!row) return false;
  const edits: PostEdits = { ...row.edits };
  if (kind.mode === "again") delete edits[kind.piece];
  if (kind.mode === "other") delete edits.extra;
  // The one-off piece alone leaves the rest as old as it was.
  const onlyExtra = row.written !== null && (kind.mode === "other" || (kind.mode === "again" && kind.piece === "extra"));
  await tx
    .update(schema.rolePosts)
    .set({
      written,
      writtenHash: onlyExtra ? row.writtenHash : hash,
      writtenAt: now,
      writtenBy: userId,
      edits,
      claimedAt: null,
      claimedHash: null,
      failedAt: null,
      failedHash: null,
    })
    .where(eq(schema.rolePosts.roleId, roleId));
  return true;
}

export async function failRunTx(tx: Tx, roleId: string, hash: string | null, now: Date): Promise<void> {
  await tx
    .update(schema.rolePosts)
    .set({ claimedAt: null, claimedHash: null, ...(hash === null ? {} : { failedAt: now, failedHash: hash }) })
    .where(eq(schema.rolePosts.roleId, roleId));
}

/** Saves (or with null, drops) a person's own text for one piece. */
export async function saveEditTx(tx: Tx, roleId: string, userId: string, piece: PostPiece, text: string | null, now: Date): Promise<boolean> {
  const [r] = await tx.select().from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  if (!r) return false;
  await tx.insert(schema.rolePosts).values({ roleId }).onConflictDoNothing();
  const [row] = await tx.select().from(schema.rolePosts).where(eq(schema.rolePosts.roleId, roleId)).for("update");
  const edits: PostEdits = { ...row.edits };
  if (text === null) delete edits[piece];
  else edits[piece] = { text, hash: publicPage(r).hash };
  await tx.update(schema.rolePosts).set({ edits, editedAt: now, editedBy: userId }).where(eq(schema.rolePosts.roleId, roleId));
  return true;
}


/** Whether the boards page should start a run: no text for today's job page, and it didn't just fail. */
export function isWritingDue({ page, row }: PostsState, now: Date = new Date()): boolean {
  if (!page.listed || row?.writtenHash === page.hash) return false;
  return !(row?.failedHash === page.hash && row.failedAt && now.getTime() - row.failedAt.getTime() < BACKOFF_MS);
}

/**
 * Listed roles with no text for their current job page, the longest unwritten
 * first: one query. `claimRunTx` still decides whether each one runs.
 */
export async function dueRolesTx(tx: Tx, now: Date = new Date()): Promise<string[]> {
  const rows = await tx
    .select({ role: schema.role, row: schema.rolePosts })
    .from(schema.role)
    .leftJoin(schema.rolePosts, eq(schema.rolePosts.roleId, schema.role.id))
    .where(and(eq(schema.role.status, "open"), eq(schema.role.takesApplications, true)))
    .orderBy(sql`${schema.rolePosts.writtenAt} asc nulls first`, schema.role.id);
  return rows.filter(({ role, row }) => isWritingDue({ page: publicPage(role), row }, now)).map(({ role }) => role.id);
}
