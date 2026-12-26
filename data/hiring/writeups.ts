import { and, eq, sql } from "drizzle-orm";
import * as z from "zod";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { WRITEUP_PART_LABELS, WRITEUP_TEXT_MAX, writeupParts, type WriteupPart } from "./model";
import * as schema from "./schema";

/**
 * The candidate writeup (E03-REQ-01..07, AD-29): one versioned row per
 * application with four texts (hiring manager's answer Q2, 2026-12-15). Operations take an open transaction and check
 * no app-role permission: callers reach them through `data/access/writeups.ts`.
 * The version check runs in SQL, so two saves from the same base version can
 * never both win, without a lock. Text never goes into history (AD-30).
 */

export const WRITE_SOMETHING_FIRST = "Write something first.";

const writeupText = (part: WriteupPart) =>
  z
    .string({ error: `Check “${WRITEUP_PART_LABELS[part]}”.` })
    .trim()
    .max(WRITEUP_TEXT_MAX, { error: `Keep “${WRITEUP_PART_LABELS[part]}” under 10,000 characters.` })
    .default("");

/**
 * Each text trimmed at the ends only (line breaks inside are kept). A first
 * save (base version 0) with all four empty is refused.
 */
export const writeupSchema = z
  .object({
    summary: writeupText("summary"),
    strengths: writeupText("strengths"),
    concerns: writeupText("concerns"),
    questions: writeupText("questions"),
    /** The version the editor started from; 0 when there was no writeup yet. */
    baseVersion: z.number({ error: "Reload the page and try again." }).int().min(0, { error: "Reload the page and try again." }),
    /** Story 3.2 (E03-REQ-11): the editor started from an AI draft; the history says so. */
    draftedWithAi: z.boolean({ error: "Reload the page and try again." }).default(false),
  })
  .refine((w) => w.baseVersion !== 0 || writeupParts.some((p) => w[p] !== ""), { error: WRITE_SOMETHING_FIRST, path: ["form"] });
export type WriteupInput = z.infer<typeof writeupSchema>;
export type WriteupTexts = Record<WriteupPart, string>;

/** The writeup as the profile shows it (E03-REQ-06). */
export type WriteupView = WriteupTexts & {
  version: number;
  updatedAt: Date;
  updatedByUserId: string;
  updatedByName: string;
};

/** E03-REQ-06: the application's writeup with its last editor's name, or null when none was written. */
export async function getWriteupTx(tx: Tx, applicationId: string): Promise<WriteupView | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({
      summary: schema.candidateWriteup.summary,
      strengths: schema.candidateWriteup.strengths,
      concerns: schema.candidateWriteup.concerns,
      questions: schema.candidateWriteup.questions,
      version: schema.candidateWriteup.version,
      updatedAt: schema.candidateWriteup.updatedAt,
      updatedByUserId: schema.candidateWriteup.updatedBy,
      updatedByName: user.name,
    })
    .from(schema.candidateWriteup)
    .innerJoin(user, eq(user.id, schema.candidateWriteup.updatedBy))
    .where(eq(schema.candidateWriteup.applicationId, applicationId));
  return row ?? null;
}

export type WriteupSaved = { applicationId: string; roleId: string; version: number; changed: boolean };

/**
 * E03-REQ-05: the save started from an older version. `details` (returned to
 * the page only, never audited) carry the stored writeup as strings so the
 * editor can show the newer text. When the stored texts already equal the
 * submitted ones (a retried save that had committed), it is the normal
 * unchanged result with the stored version instead: no history, no event.
 */
async function staleTx(tx: Tx, applicationId: string, roleId: string, texts: WriteupTexts): Promise<WriteupSaved> {
  const current = await getWriteupTx(tx, applicationId);
  if (current && writeupParts.every((p) => current[p] === texts[p])) {
    return { applicationId, roleId, version: current.version, changed: false };
  }
  const who = current?.updatedByName ?? "Someone";
  throw new HiringInputError(
    "conflict",
    `${who} changed this writeup after you opened it, so your save was not made. Their text is below.`,
    undefined,
    {
      version: String(current?.version ?? 0),
      summary: current?.summary ?? "",
      strengths: current?.strengths ?? "",
      concerns: current?.concerns ?? "",
      questions: current?.questions ?? "",
      updatedBy: who,
      updatedAt: current?.updatedAt.toISOString() ?? "",
    },
  );
}

/**
 * E03-REQ-01..05: saves the four texts from `baseVersion`. Null when the
 * application is unknown. The same texts at the current version change
 * nothing (`changed: false`, no history). A save from any other version throws
 * HiringInputError `conflict` with the stored writeup, unless the stored
 * texts already equal the submitted ones (unchanged, stored version); nothing
 * is written.
 * A changed save raises the version by one and appends `writeup_updated`, or
 * `writeup_drafted_ai` when the editor started from an AI draft (E03-REQ-11).
 */
export async function saveWriteupTx(tx: Tx, applicationId: string, userId: string, input: WriteupInput): Promise<WriteupSaved | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const now = new Date();
  const { baseVersion } = input;
  const texts: WriteupTexts = { summary: input.summary, strengths: input.strengths, concerns: input.concerns, questions: input.questions };

  let version: number;
  if (baseVersion === 0) {
    // First save: a concurrent first save makes this insert nothing, and this save a conflict.
    const [inserted] = await tx
      .insert(schema.candidateWriteup)
      .values({ applicationId, ...texts, version: 1, createdAt: now, updatedAt: now, updatedBy: userId })
      .onConflictDoNothing()
      .returning({ version: schema.candidateWriteup.version });
    if (!inserted) return staleTx(tx, applicationId, app.roleId, texts);
    version = inserted.version;
  } else {
    const [stored] = await tx
      .select({
        summary: schema.candidateWriteup.summary,
        strengths: schema.candidateWriteup.strengths,
        concerns: schema.candidateWriteup.concerns,
        questions: schema.candidateWriteup.questions,
        version: schema.candidateWriteup.version,
      })
      .from(schema.candidateWriteup)
      .where(eq(schema.candidateWriteup.applicationId, applicationId));
    if (stored && stored.version === baseVersion && writeupParts.every((p) => stored[p] === texts[p])) {
      return { applicationId, roleId: app.roleId, version: stored.version, changed: false };
    }
    const [updated] = await tx
      .update(schema.candidateWriteup)
      .set({ ...texts, version: sql`${schema.candidateWriteup.version} + 1`, updatedAt: now, updatedBy: userId })
      .where(and(eq(schema.candidateWriteup.applicationId, applicationId), eq(schema.candidateWriteup.version, baseVersion)))
      .returning({ version: schema.candidateWriteup.version });
    if (!updated) return staleTx(tx, applicationId, app.roleId, texts);
    version = updated.version;
  }

  await appendHistoryTx(tx, { applicationId, actorUserId: userId, kind: input.draftedWithAi ? "writeup_drafted_ai" : "writeup_updated" });
  return { applicationId, roleId: app.roleId, version, changed: true };
}
