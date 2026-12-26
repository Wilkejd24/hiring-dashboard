import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { isUniqueViolation } from "@/data/core/errors";
import { person, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import * as schema from "./schema";

/**
 * Legal holds (story 6.6, E06-REQ-07..10). Every operation takes an open
 * transaction and checks no permission: staff reach them through
 * `data/access/records.ts`. The reason is stored here only; callers put ids
 * and the scope in audit details, never the reason (AD-4).
 */

export const LEGAL_HOLD_REASON_MAX = schema.LEGAL_HOLD_REASON_MAX;
export const HOLD_REASON_REQUIRED = "Enter a reason for the hold.";
export const ALREADY_HELD_CANDIDATE = "This candidate is already on legal hold.";
export const ALREADY_HELD_ROLE = "This role is already on legal hold.";

export const legalHoldScopes = ["person", "role"] as const;
export type LegalHoldScope = (typeof legalHoldScopes)[number];

/** E06-REQ-07, 10: a candidate (person) or a role, and a reason of 1–1,000 characters. */
export const placeHoldSchema = z.object({
  scope: z.enum(legalHoldScopes, { error: "Choose a candidate or a role." }),
  targetId: z.uuid({ error: "Choose a candidate or a role." }),
  reason: z
    .string({ error: HOLD_REASON_REQUIRED })
    .trim()
    .min(1, { error: HOLD_REASON_REQUIRED })
    .max(LEGAL_HOLD_REASON_MAX, { error: `Keep the reason to ${LEGAL_HOLD_REASON_MAX} characters or fewer.` })
    .refine((t) => !t.includes("\u0000"), { error: "Remove the unusual character from the reason." }),
});
export type PlaceHoldInput = z.infer<typeof placeHoldSchema>;

export const holdIdSchema = z.uuid();

/** What the audit event of a place or release may hold: ids and the scope (AD-4). */
export type HoldChange = { id: string; scope: LegalHoldScope; personId: string | null; roleId: string | null };

const scopeOf = (row: { personId: string | null }): LegalHoldScope => (row.personId ? "person" : "role");

/** E06-REQ-07: places a hold; null when the candidate or role is unknown. One active hold per target. */
export async function placeHoldTx(tx: Tx, userId: string, input: PlaceHoldInput): Promise<HoldChange | null> {
  const isPerson = input.scope === "person";
  const target = isPerson
    ? await tx.select({ id: person.id }).from(person).where(eq(person.id, input.targetId)).for("update")
    : await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, input.targetId)).for("update");
  if (target.length === 0) return null;
  const alreadyHeld = new HiringInputError("already_held", isPerson ? ALREADY_HELD_CANDIDATE : ALREADY_HELD_ROLE);
  const active = await tx
    .select({ id: schema.legalHold.id })
    .from(schema.legalHold)
    .where(
      and(
        isNull(schema.legalHold.releasedAt),
        isPerson ? eq(schema.legalHold.personId, input.targetId) : eq(schema.legalHold.roleId, input.targetId),
      ),
    );
  if (active.length > 0) throw alreadyHeld;
  const id = uuidv7();
  try {
    await tx.insert(schema.legalHold).values({
      id,
      personId: isPerson ? input.targetId : null,
      roleId: isPerson ? null : input.targetId,
      reason: input.reason,
      placedBy: userId,
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw alreadyHeld;
    throw error;
  }
  return { id, scope: input.scope, personId: isPerson ? input.targetId : null, roleId: isPerson ? null : input.targetId };
}

/** E06-REQ-09: releases an active hold (who and when); the row stays. Null when unknown or already released. */
export async function releaseHoldTx(tx: Tx, userId: string, holdId: string): Promise<HoldChange | null> {
  const [row] = await tx
    .update(schema.legalHold)
    .set({ releasedBy: userId, releasedAt: sql`now()` })
    .where(and(eq(schema.legalHold.id, holdId), isNull(schema.legalHold.releasedAt)))
    .returning({ id: schema.legalHold.id, personId: schema.legalHold.personId, roleId: schema.legalHold.roleId });
  return row ? { ...row, scope: scopeOf(row) } : null;
}

/** An active hold as staff see it. `reason` is null when the viewer may not read it. */
export type ActiveHold = {
  id: string;
  scope: LegalHoldScope;
  personId: string | null;
  personName: string | null;
  roleId: string | null;
  roleTitle: string | null;
  reason: string | null;
  placedAt: Date;
  placedByName: string;
  /** A candidate hold on the Records page: where that candidate's newest application is (E07-REQ-106). */
  newestApplication?: { roleId: string; applicationId: string } | null;
};

const placer = alias(user, "hold_placer");

function activeHoldsQuery(tx: Tx) {
  return tx
    .select({
      id: schema.legalHold.id,
      personId: schema.legalHold.personId,
      personName: person.name,
      roleId: schema.legalHold.roleId,
      roleTitle: schema.role.title,
      reason: schema.legalHold.reason,
      placedAt: schema.legalHold.placedAt,
      placedByName: placer.name,
    })
    .from(schema.legalHold)
    .leftJoin(person, eq(person.id, schema.legalHold.personId))
    .leftJoin(schema.role, eq(schema.role.id, schema.legalHold.roleId))
    .innerJoin(placer, eq(placer.id, schema.legalHold.placedBy));
}

const withScope = (showReasons: boolean) => (row: Omit<ActiveHold, "scope">): ActiveHold => ({
  ...row,
  scope: scopeOf(row),
  reason: showReasons ? row.reason : null,
});

/** E06-REQ-07: every active hold, newest first (the Records page). */
export async function listActiveHoldsTx(tx: Tx): Promise<ActiveHold[]> {
  const rows = await activeHoldsQuery(tx).where(isNull(schema.legalHold.releasedAt)).orderBy(desc(schema.legalHold.placedAt));
  const holds = rows.map(withScope(true));
  const personIds = [...new Set(holds.flatMap((h) => (h.personId ? [h.personId] : [])))];
  if (personIds.length === 0) return holds;
  // Newest application per held candidate, by when it was created (ids break a tie).
  const apps = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .where(inArray(schema.application.personId, personIds))
    .orderBy(desc(schema.application.createdAt), desc(schema.application.id));
  const newest = new Map<string, { roleId: string; applicationId: string }>();
  for (const a of apps) if (!newest.has(a.personId)) newest.set(a.personId, { roleId: a.roleId, applicationId: a.id });
  return holds.map((h) => (h.personId ? { ...h, newestApplication: newest.get(h.personId) ?? null } : h));
}

/** E06-REQ-06, 08: the active holds covering one application (its candidate's, its role's). */
export async function holdsCoveringApplicationTx(
  tx: Tx,
  app: { personId: string; roleId: string },
  showReasons: boolean,
): Promise<ActiveHold[]> {
  const rows = await activeHoldsQuery(tx)
    .where(
      and(
        isNull(schema.legalHold.releasedAt),
        or(eq(schema.legalHold.personId, app.personId), eq(schema.legalHold.roleId, app.roleId)),
      ),
    )
    .orderBy(desc(schema.legalHold.placedAt));
  return rows.map(withScope(showReasons));
}

/** The role's active hold, if any (the role's Setup tab). */
export async function activeRoleHoldTx(tx: Tx, roleId: string): Promise<ActiveHold | null> {
  const rows = await activeHoldsQuery(tx).where(and(isNull(schema.legalHold.releasedAt), eq(schema.legalHold.roleId, roleId)));
  return rows.map(withScope(true))[0] ?? null;
}
