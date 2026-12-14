import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { user } from "@/src/core/schema";
import type { Db } from "@/src/platform/db";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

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
  const inserted = await db
    .insert(user)
    .values({
      id: uuidv7(),
      email: parsed.data,
      name: nameFromEmail(parsed.data),
      appRole: "admin",
      active: true,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: user.email })
    .returning({ id: user.id });
  return inserted.length > 0;
}
