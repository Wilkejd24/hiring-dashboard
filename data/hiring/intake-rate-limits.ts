// The limits on public requests: hashed keys, counting attempts, refusing and pruning them.

import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/** E04-REQ-13: per network address, applications an hour. */
export const APPLY_PER_ADDRESS_PER_HOUR = 10;
/** E04-REQ-13: per email and role, applications a day. */
export const APPLY_PER_EMAIL_ROLE_PER_DAY = 3;
/** Refusals per network address an hour that are still written to the audit log. */
export const RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR = 20;
/** Attempt rows older than this are deleted by the cron tick. */
export const ATTEMPT_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const encoder = new TextEncoder();
const MIN_SECRET_LENGTH = 32;

/**
 * AD-E4-4: the rate-limit key, HMAC-SHA256 with `FILE_LINK_SECRET` over
 * `intake:<value>`, hex. No address or email is stored in clear. A missing
 * or short secret fails closed (throws).
 */
export async function intakeKeyHash(value: string, secret: string | undefined = process.env.FILE_LINK_SECRET): Promise<string> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`intake:${value}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The keys one application counts against: its network address, and its email with the role. */
export async function applyKeys(ip: string | null, email: string | null, roleId: string) {
  return {
    address: ip ? await intakeKeyHash(`ip:${ip}`) : null,
    emailRole: email ? await intakeKeyHash(`email-role:${email.trim().toLowerCase()}:${roleId}`) : null,
  };
}

export type RateCheck = "ok" | "rate_ip" | "rate_email";

async function countSince(tx: Tx, kind: schema.IntakeAttemptKind, keyHash: string, since: Date): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(schema.intakeAttempt)
    .where(and(eq(schema.intakeAttempt.kind, kind), eq(schema.intakeAttempt.keyHash, keyHash), gte(schema.intakeAttempt.createdAt, since)));
  return Number(row?.n ?? 0);
}

async function applyRate(tx: Tx, keys: { address: string | null; emailRole: string | null }, now: Date): Promise<RateCheck> {
  if (keys.address && (await countSince(tx, "apply", keys.address, new Date(now.getTime() - HOUR_MS))) >= APPLY_PER_ADDRESS_PER_HOUR) return "rate_ip";
  if (keys.emailRole && (await countSince(tx, "apply", keys.emailRole, new Date(now.getTime() - DAY_MS))) >= APPLY_PER_EMAIL_ROLE_PER_DAY) return "rate_email";
  return "ok";
}

/**
 * E04-REQ-13, read only: whether an application with these keys would be
 * refused now (the 11th from one address in an hour, the 4th for one email
 * and role in a day). Counts nothing, so the caller can refuse a limited
 * submission before storing its files; the attempt itself is counted by
 * `recordAttemptTx` in the save transaction.
 */
export async function countRateTx(tx: Tx, keys: { address: string | null; emailRole: string | null }, now: Date = new Date()): Promise<RateCheck> {
  return applyRate(tx, keys, now);
}

/**
 * E04-REQ-13: in the transaction that saves the application (or records a
 * repeat), checks the limits again and counts the attempt (one row per key)
 * when allowed; a refused one is not counted. Because the row is written in
 * that transaction, a save that fails or is refused later (storage, a
 * changed form, a role that stopped taking applications) rolls the attempt
 * back with it and uses no slot. Concurrent checks of one key wait on a
 * transaction-scoped advisory lock, held until the save commits.
 */
export async function recordAttemptTx(tx: Tx, keys: { address: string | null; emailRole: string | null }, now: Date = new Date()): Promise<RateCheck> {
  const present = [keys.address, keys.emailRole].filter((k): k is string => Boolean(k)).sort();
  for (const k of present) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${k}, 0))`);
  const rate = await applyRate(tx, keys, now);
  if (rate !== "ok") return rate;
  if (present.length > 0) {
    await tx.insert(schema.intakeAttempt).values(present.map((keyHash) => ({ id: uuidv7(), kind: "apply" as const, keyHash, createdAt: now })));
  }
  return "ok";
}

/** E04-REQ-19 (AD-E4-4): "Email me my link again" per network address an hour. */
export const LINK_AGAIN_PER_ADDRESS_PER_HOUR = 10;
/** E04-REQ-19 (AD-E4-4): "Email me my link again" per email an hour. */
export const LINK_AGAIN_PER_EMAIL_PER_HOUR = 3;

/** The keys one "link again" request counts against: its network address, and its email. */
export async function linkAgainKeys(ip: string | null, email: string) {
  return {
    address: ip ? await intakeKeyHash(`ip:${ip}`) : null,
    email: await intakeKeyHash(`email:${email.trim().toLowerCase()}`),
  };
}

/**
 * E04-REQ-19: refuses the 11th "link again" from one address in an hour and
 * the 4th for one email in an hour (kind `link_again`). An allowed request is
 * counted before anything is issued; a refused one is not.
 */
export async function checkLinkAgainRateTx(tx: Tx, keys: { address: string | null; email: string }, now: Date = new Date()): Promise<RateCheck> {
  const present = [keys.address, keys.email].filter((k): k is string => Boolean(k)).sort();
  for (const k of present) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`link_again:${k}`}, 0))`);
  const since = new Date(now.getTime() - HOUR_MS);
  if (keys.address && (await countSince(tx, "link_again", keys.address, since)) >= LINK_AGAIN_PER_ADDRESS_PER_HOUR) return "rate_ip";
  if ((await countSince(tx, "link_again", keys.email, since)) >= LINK_AGAIN_PER_EMAIL_PER_HOUR) return "rate_email";
  await tx.insert(schema.intakeAttempt).values(present.map((keyHash) => ({ id: uuidv7(), kind: "link_again" as const, keyHash, createdAt: now })));
  return "ok";
}

/** Changes to an interview time already asked for, per interview a day: each one emails the interviewers. */
export const PICK_CHANGES_PER_INTERVIEW_PER_DAY = 10;

/**
 * Counts one change of the asked-for time and says whether it may go ahead. A refused one is not counted. The caller
 * holds the interview's row lock. Kind `refused` is shared (a check fixes the kinds); the key keeps the counts apart.
 */
export async function takePickChangeTx(tx: Tx, interviewId: string, now: Date): Promise<boolean> {
  const keyHash = await intakeKeyHash(`pick-change:${interviewId}`);
  if ((await countSince(tx, "refused", keyHash, new Date(now.getTime() - DAY_MS))) >= PICK_CHANGES_PER_INTERVIEW_PER_DAY) return false;
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind: "refused", keyHash, createdAt: now });
  return true;
}

/**
 * Counts one refused request from an address (kind `refused`) and returns how
 * many it has had in the last hour, this one included. The caller writes the
 * `intake.refused` audit event only up to RECORDED_REFUSALS_PER_ADDRESS_PER_HOUR,
 * so one client cannot grow the permanent audit log without bound.
 */
export async function countRefusalTx(tx: Tx, addressKey: string, now: Date = new Date()): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`refused:${addressKey}`}, 0))`);
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind: "refused", keyHash: addressKey, createdAt: now });
  const [row] = await tx
    .select({ n: count() })
    .from(schema.intakeAttempt)
    .where(
      and(
        eq(schema.intakeAttempt.kind, "refused"),
        eq(schema.intakeAttempt.keyHash, addressKey),
        gte(schema.intakeAttempt.createdAt, new Date(now.getTime() - HOUR_MS)),
      ),
    );
  return Number(row?.n ?? 0);
}

/** Deletes attempt rows older than 2 days (the cron tick). Returns how many. */
export async function pruneAttemptsTx(tx: Tx, now: Date = new Date()): Promise<number> {
  const deleted = await tx
    .delete(schema.intakeAttempt)
    .where(lt(schema.intakeAttempt.createdAt, new Date(now.getTime() - ATTEMPT_RETENTION_MS)))
    .returning({ id: schema.intakeAttempt.id });
  return deleted.length;
}
