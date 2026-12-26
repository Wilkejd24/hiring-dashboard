// The user lookups and the refusal record that signing in needs.

import { eq } from "drizzle-orm";
import { recordAuditEventSafely } from "@/data/core/audit";
import * as schema from "@/data/core/schema";
import { type Db } from "@/data/platform/db";

/** The user with this (lowercased) address, active or not, or null. */
export async function findUserForLink(db: Db, email: string) {
  const [found] = await db
    .select({ id: schema.user.id, active: schema.user.active })
    .from(schema.user)
    .where(eq(schema.user.email, email.trim().toLowerCase()))
    .limit(1);
  return found ?? null;
}

export async function findActiveUser(db: Db, userId: string) {
  const [found] = await db
    .select({ active: schema.user.active, email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return found?.active === true ? found : null;
}

/**
 * Like `findActiveUser`, but waits for a deactivation still holding the row's
 * lock and then reads its committed result (retro A8).
 */
export async function isActiveUserAfterPendingChanges(db: Db, userId: string) {
  const [found] = await db
    .select({ active: schema.user.active })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .for("share");
  return found?.active === true;
}

export async function recordInactiveUserRefusal(db: Db, userId: string) {
  await recordAuditEventSafely(db, {
    actorUserId: userId,
    action: "sign_in.refused",
    outcome: "refused",
    recordType: "user",
    recordId: userId,
    details: { reason: "inactive_user" },
  });
}
