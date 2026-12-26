import { and, desc, eq, sql } from "drizzle-orm";
import { auditEvent, user } from "@/data/core/schema";
import { staffBaseUrl } from "@/data/core/addresses";
import { NotPermittedError } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { welcomeEmail } from "@/data/identity/email-templates";
import { getUserTx, userIdSchema, type UserSummary } from "@/data/identity/users";
import { getDb, type Tx } from "@/data/platform/db";
import { sendEmail } from "@/data/platform/email";
import { assertAccess, isAccessRefused, withAccess, type Actor } from "./index";
import { firstNameOf } from "@/data/core/first-name";

/** Story 19.24: the welcome email, through the data access layer. Needs `user.manage`. */

const SENT = "user.welcome_sent";

/** A second send within this long is held, so two presses send one email. */
const HOLD_MS = 60_000;

/** `held`: one went less than a minute ago. `refused`: not allowed, or their access is off (recorded). */
export type WelcomeResult = "sent" | "held" | "failed" | "refused";

const sentTo = (id: string) => and(eq(auditEvent.recordId, id), eq(auditEvent.action, SENT), eq(auditEvent.outcome, "allowed"));

async function lastSentTx(tx: Tx | ReturnType<typeof getDb>, id: string): Promise<Date | null> {
  const [row] = await tx.select({ at: auditEvent.occurredAt }).from(auditEvent).where(sentTo(id)).orderBy(desc(auditEvent.occurredAt)).limit(1);
  return row?.at ?? null;
}

/** When they were last sent one, or null for never. Read from the access log; the read itself is not recorded. */
export async function lastWelcomeSent(actor: Actor | null, id: string): Promise<Date | null> {
  await assertAccess(actor, { permission: "user.manage", action: "user.viewed", record: { type: "user", id } });
  return userIdSchema.safeParse(id).success ? lastSentTx(getDb(), id) : null;
}

/** Who added them, as the log has it. */
async function addedByTx(tx: Tx, id: string): Promise<string | null> {
  const [row] = await tx
    .select({ name: user.name })
    .from(auditEvent)
    .innerJoin(user, eq(user.id, auditEvent.actorUserId))
    .where(and(eq(auditEvent.recordId, id), eq(auditEvent.action, "user.created"), eq(auditEvent.outcome, "allowed")))
    .limit(1);
  return row?.name ?? null;
}

/**
 * Sends it and records `user.welcome_sent`. Call it after the person is saved: nothing here changes them, and it
 * answers `failed` instead of throwing. A send that fails records nothing, so "last sent" stays true.
 * `areasFor` says what the person can open today.
 */
export async function sendWelcome(actor: Actor | null, id: string, areasFor: (person: UserSummary) => Promise<string[]>): Promise<WelcomeResult> {
  let held = false;
  try {
    const sent = await withAccess<UserSummary | null>(
      actor,
      { permission: "user.manage", action: SENT, record: { type: "user", id }, details: (u) => ({ email: u.email, name: u.name }) },
      async (tx, allowed) => {
        if (!userIdSchema.safeParse(id).success) return null;
        // Presses for one person take turns, so the second sees the first one's record.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`welcome:${id}`}, 0))`);
        const person = await getUserTx(tx, id);
        if (!person) return null;
        if (!person.active) throw new NotPermittedError("access_off", "Their access is off, so they can't be sent a welcome email.");
        const last = await lastSentTx(tx, id);
        if (last && Date.now() - last.getTime() < HOLD_MS) {
          held = true;
          return null;
        }
        const portalUrl = staffBaseUrl();
        if (!portalUrl) throw new Error("The staff address is not set.");
        await sendEmail(
          welcomeEmail({
            to: person.email,
            firstName: firstNameOf(person.name),
            addedBy: (await addedByTx(tx, id)) ?? allowed.name,
            portalUrl,
            areas: await areasFor(person),
          }),
        );
        return person;
      },
    );
    if (held) return "held";
    return sent ? "sent" : "failed";
  } catch (error) {
    if (isAccessRefused(error)) return "refused";
    console.error("welcome_email.failed", errorFields(error));
    return "failed";
  }
}
