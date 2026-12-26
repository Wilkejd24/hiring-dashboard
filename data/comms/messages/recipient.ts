// Who a message goes to, who sends it and where a reply goes, read from the database.

import { eq } from "drizzle-orm";
import { person, user } from "@/data/core/schema";
import { can } from "@/data/identity/permissions";
import { accessColumns } from "@/data/identity/who-can";
import { applicationIdSchema } from "@/data/hiring/candidates";
import * as hiring from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";

type Recipient = { applicationId: string; roleId: string; roleTitle: string; personName: string; email: string | null };

export async function recipientTx(tx: Tx, applicationId: string): Promise<Recipient | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({
      applicationId: hiring.application.id,
      roleId: hiring.role.id,
      roleTitle: hiring.role.title,
      personName: person.name,
      email: person.email,
    })
    .from(hiring.application)
    .innerJoin(hiring.role, eq(hiring.role.id, hiring.application.roleId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(eq(hiring.application.id, applicationId));
  return row ?? null;
}

export async function senderTx(tx: Tx, userId: string): Promise<{ name: string; email: string }> {
  const [row] = await tx.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId));
  return row;
}

/**
 * A stored Reply-To can be a staff member's own address. Story 19.1: asked again
 * when the message goes, so a candidate is never invited to write to someone who
 * has since lost `candidate.view`.
 */
export async function replyToNowTx(tx: Tx, replyTo: string | null): Promise<string | null> {
  if (!replyTo) return null;
  const [owner] = await tx.select(accessColumns).from(user).where(eq(user.email, replyTo));
  if (!owner || can(owner, "candidate.view")) return replyTo;
  return process.env.EMAIL_REPLY_TO?.trim() || null;
}
