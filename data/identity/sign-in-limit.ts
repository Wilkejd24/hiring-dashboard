/**
 * How often a sign-in link may be asked for, counted in `intake_attempt` so it holds across isolates.
 * Known and unknown addresses count alike. A refused request is not counted, so the window always frees.
 */
import { and, count, eq, gte, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { intakeAttempt } from "@/data/hiring/schema";
import { errorFields } from "@/data/core/log";
import { intakeKeyHash } from "@/data/hiring/intake-rate-limits";
import { clientAddress } from "@/data/http/client-address";
import type { Db } from "@/data/platform/db";

export const SIGN_IN_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const SIGN_IN_PER_EMAIL = 5;
/** Higher than per email: the church office shares one network address. */
export const SIGN_IN_PER_ADDRESS = 20;

/** Counts this request and says whether a link may be sent for it. A check that fails lets it through. */
export async function maySendSignInLink(db: Db, email: string, headers: Headers | undefined, now: Date = new Date()): Promise<boolean> {
  // The end-to-end run only: real email is never captured.
  if (process.env.SIGN_IN_LIMIT === "off" && process.env.EMAIL_TRANSPORT === "capture") return true;
  try {
    const ip = headers ? clientAddress(headers) : null;
    const keys = [
      { kind: "sign_in_email" as const, max: SIGN_IN_PER_EMAIL, hash: await intakeKeyHash(`sign-in-email:${email.trim().toLowerCase()}`) },
      ...(ip ? [{ kind: "sign_in_address" as const, max: SIGN_IN_PER_ADDRESS, hash: await intakeKeyHash(`ip:${ip}`) }] : []),
    ];
    const over = await db.transaction(async (tx) => {
      // In one order everywhere, so two requests cannot wait on each other.
      for (const k of [...keys].sort((a, b) => (a.hash < b.hash ? -1 : 1))) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`sign_in:${k.hash}`}, 0))`);
      for (const k of keys) {
        const [row] = await tx
          .select({ n: count() })
          .from(intakeAttempt)
          .where(and(eq(intakeAttempt.kind, k.kind), eq(intakeAttempt.keyHash, k.hash), gte(intakeAttempt.createdAt, new Date(now.getTime() - SIGN_IN_LIMIT_WINDOW_MS))));
        if (Number(row?.n ?? 0) >= k.max) return k.kind;
      }
      await tx.insert(intakeAttempt).values(keys.map((k) => ({ id: uuidv7(), kind: k.kind, keyHash: k.hash, createdAt: now })));
      return null;
    });
    if (over) console.warn("sign_in_link.rate_limited", { limit: over });
    return !over;
  } catch (error) {
    console.error("sign_in_link.limit_check_failed", errorFields(error));
    return true;
  }
}
