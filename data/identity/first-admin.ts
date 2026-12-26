import { emailSchema as emailAddressSchema } from "@/data/core/email";
import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { recordAuditEvent } from "@/data/core/audit";
import { user } from "@/data/core/schema";
import type { Db } from "@/data/platform/db";
import { adminAccess } from "./permissions";

const emailSchema = emailAddressSchema;

/** "jane.doe@church.org" -> "Jane Doe". Admins can rename users later (story 1.2). */
export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  const words = local.split(/[._+-]+/).filter(Boolean);
  if (words.length === 0) return local;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/**
 * E01-REQ-07: when there are no users, create one active admin from
 * FIRST_ADMIN_EMAIL. Workers has no startup hook, so this runs before each
 * link request. Safe to repeat and to race: the email is unique.
 * Records `user.created` with the new admin in the same transaction.
 * Returns true when it created the admin.
 */
export async function ensureFirstAdmin(
  db: Db,
  configuredEmail: string | undefined = process.env.FIRST_ADMIN_EMAIL,
): Promise<boolean> {
  const parsed = emailSchema.safeParse(configuredEmail ?? "");
  if (!parsed.success) return false;

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(user);
  if (count > 0) return false;

  const now = new Date();
  // The new admin and its `user.created` event commit together (retro A9).
  // Nobody is signed in yet, so the event has no actor.
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(user)
      .values({
        id: uuidv7(),
        email: parsed.data,
        name: nameFromEmail(parsed.data),
        ...adminAccess(false),
        communicationsAccess: true,
        active: true,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id, email: user.email, name: user.name });
    const [created] = inserted;
    if (!created) return false;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "user.created",
      outcome: "allowed",
      recordType: "user",
      recordId: created.id,
      details: { email: created.email, name: created.name, appRole: "admin", source: "first_admin" },
    });
    return true;
  });
}
