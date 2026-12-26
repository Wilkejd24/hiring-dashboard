/**
 * Story 19.21: the 6-digit code in the sign-in email. The code and the link are one request, and the link's own row
 * (`magic-link:…`, made and used up by Better Auth's plugin) decides whether that request still stands: a code signs in
 * only if it is the one to delete that row. So whichever is used first ends the other, also when both come at once.
 *
 * Beside it, one row per request (`sign-in-code:<email>:<hash of the token in the asking browser's cookie>`) holds a
 * keyed hash of the code and the wrong tries. A new request ends the same browser's earlier one for that address;
 * signing in, or being turned off, ends all of a person's requests (`endSignInRequests`).
 * Unknown addresses get the same rows and the same cookie, so nothing here tells them apart.
 */
import { constantTimeEqual, generateRandomString } from "better-auth/crypto";
import { and, count, eq, gt, gte, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { isValidEmail, normalizeEmail } from "@/data/core/email-format";
import { verification } from "@/data/core/schema";
import { intakeKeyHash } from "@/data/hiring/intake-rate-limits";
import { intakeAttempt } from "@/data/hiring/schema";
import type { Db, Tx } from "@/data/platform/db";

/** The asking browser's cookie: its token, and the address it typed (so the page can say it and ask again). */
export const SIGN_IN_REQUEST_COOKIE = "sign_in_request";

/** Wrong tries that end one code. */
export const CODE_TRIES = 5;
/** Over all requests, in a day. A code is one in a million, so this is what makes guessing for months hopeless. */
export const CODE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WRONG_CODES_PER_EMAIL = 20;
/** Every refused code counts here. Higher: the church office shares one network address. */
export const REFUSED_CODES_PER_ADDRESS = 60;

export type CodeRefusal = "wrong_code" | "too_many_tries" | "expired" | "used_or_replaced" | "no_request" | "limit_email" | "limit_address";
export type CodeResult = { ok: true; email: string } | { ok: false; reason: CodeRefusal; email: string | null };

const rowSchema = z.object({ code: z.string(), tries: z.number(), link: z.string() });
const lockFor = (email: string) => `sign-in-code:${email}`;
const identifierFor = (email: string, hashedToken: string) => `${lockFor(email)}:${hashedToken}`;

const tokenHash = (token: string, secret: string) => intakeKeyHash(`sign-in-browser:${token}`, secret);
/** Made with the token too, so equal codes never have equal hashes. */
const codeHash = (token: string, code: string, secret: string) => intakeKeyHash(`sign-in-code:${token}:${code}`, secret);

const requestCookieValue = (token: string, email: string) => `${token}.${Buffer.from(email, "utf8").toString("base64url")}`;

/** What the cookie says, or null. It is the visitor's to change: only the token's match with the row proves anything. */
export function readRequestCookie(value: string | null | undefined): { token: string; email: string } | null {
  const [, token, address] = value?.match(/^([A-Za-z0-9_-]{32,64})\.([A-Za-z0-9_-]{1,480})$/) ?? [];
  if (!token || !address) return null;
  const email = normalizeEmail(Buffer.from(address, "base64url").toString("utf8"));
  return isValidEmail(email) ? { token, email } : null;
}

const lock = (tx: Tx, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);

const findRow = async (tx: Tx, identifier: string) =>
  (await tx.select().from(verification).where(eq(verification.identifier, identifier)).limit(1).for("update"))[0];

/** Ends every open request for this address, codes and links, whichever browser asked. */
export async function endSignInRequests(tx: Tx, typed: string): Promise<void> {
  const email = normalizeEmail(typed);
  await lock(tx, lockFor(email));
  // The plugin keeps a link's address in its row's JSON; the CASE keeps the cast to those rows.
  await tx.delete(verification).where(
    sql`CASE WHEN ${verification.identifier} LIKE 'magic-link:%'
      THEN lower(${verification.value}::jsonb->>'email') = ${email}
      ELSE starts_with(${verification.identifier}, ${`${lockFor(email)}:`}) END`,
  );
}

/**
 * Starts a request beside the link just made. `cookie` is what the asking browser held: its earlier request for the
 * same address ends. The code and token are returned once and kept nowhere.
 */
export async function startCode(db: Db, { email: typed, cookie, link, secret, expiresAt }: { email: string; cookie: string | null; link: string; secret: string; expiresAt: Date }) {
  const email = normalizeEmail(typed);
  const code = generateRandomString(6, "0-9");
  const token = generateRandomString(43);
  const value = JSON.stringify({ code: await codeHash(token, code, secret), tries: 0, link });
  const identifier = identifierFor(email, await tokenHash(token, secret));
  const asked = readRequestCookie(cookie);
  const earlier = asked?.email === email ? identifierFor(email, await tokenHash(asked.token, secret)) : null;
  await db.transaction(async (tx) => {
    await lock(tx, lockFor(email));
    const before = earlier && (await findRow(tx, earlier));
    if (before) {
      const old = parseRow(before.value);
      if (old) await tx.delete(verification).where(eq(verification.identifier, old.link));
      await tx.delete(verification).where(eq(verification.id, before.id));
    }
    await tx.insert(verification).values({ id: uuidv7(), identifier, value, expiresAt });
  });
  return { code, cookie: requestCookieValue(token, email) };
}

function parseRow(value: string) {
  try {
    return rowSchema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

/**
 * Checks a typed code and, when it is right, uses the request up. All tries for one address wait for each other (the
 * lock), and a wrong one is counted in the same transaction, so several at once are counted one by one. Any failure
 * of the check itself throws: no code signs in without it.
 */
export async function takeCode(db: Db, { cookie, code, ip, secret, now = new Date() }: { cookie: string | null; code: string; ip: string | null; secret: string; now?: Date }): Promise<CodeResult> {
  const asked = readRequestCookie(cookie);
  const email = asked?.email ?? null;
  // The kinds are the sending limit's; the keys are this check's own, so the counts never mix.
  const byEmail = email ? { kind: "sign_in_email" as const, keyHash: await intakeKeyHash(`sign-in-code-email:${email}`) } : null;
  const byAddress = ip ? { kind: "sign_in_address" as const, keyHash: await intakeKeyHash(`sign-in-code-ip:${ip}`) } : null;
  const given = asked ? { identifier: identifierFor(asked.email, await tokenHash(asked.token, secret)), code: await codeHash(asked.token, code, secret) } : null;

  return db.transaction(async (tx): Promise<CodeResult> => {
    // Always the address first, then the email, so two requests cannot wait on each other.
    if (byAddress) await lock(tx, `sign_in_code:${byAddress.keyHash}`);
    if (email) await lock(tx, lockFor(email));

    const over = async (key: { kind: "sign_in_email" | "sign_in_address"; keyHash: string } | null, max: number) => {
      if (!key) return false;
      const since = new Date(now.getTime() - CODE_LIMIT_WINDOW_MS);
      const [row] = await tx.select({ n: count() }).from(intakeAttempt).where(and(eq(intakeAttempt.kind, key.kind), eq(intakeAttempt.keyHash, key.keyHash), gte(intakeAttempt.createdAt, since)));
      return Number(row?.n ?? 0) >= max;
    };
    const refuse = async (reason: CodeRefusal, wrong = false): Promise<CodeResult> => {
      const counted = [byAddress, wrong ? byEmail : null].filter((k) => k !== null);
      if (counted.length) await tx.insert(intakeAttempt).values(counted.map((k) => ({ id: uuidv7(), ...k, createdAt: now })));
      return { ok: false, reason, email };
    };

    // Over a limit nothing is counted, so the window always frees.
    if (await over(byAddress, REFUSED_CODES_PER_ADDRESS)) return { ok: false, reason: "limit_address", email };
    if (!email || !given) return refuse("no_request");
    // Found by the cookie's token, so another browser gets no further and uses up none of this request's tries.
    const row = await findRow(tx, given.identifier);
    const kept = row && parseRow(row.value);
    if (!row || !kept) return refuse("used_or_replaced");
    if (await over(byEmail, WRONG_CODES_PER_EMAIL)) return { ok: false, reason: "limit_email", email };
    if (row.expiresAt <= now) return refuse("expired");
    if (kept.tries >= CODE_TRIES) return refuse("too_many_tries");
    const linkStands = and(eq(verification.identifier, kept.link), gt(verification.expiresAt, now));
    if ((await tx.select({ id: verification.id }).from(verification).where(linkStands)).length === 0) return refuse("used_or_replaced");

    if (!constantTimeEqual(kept.code, given.code)) {
      const tries = kept.tries + 1;
      await tx.update(verification).set({ value: JSON.stringify({ ...kept, tries }), updatedAt: now }).where(eq(verification.id, row.id));
      return refuse(tries >= CODE_TRIES ? "too_many_tries" : "wrong_code", true);
    }
    // The link may be opened at this very moment: only one of the two deletes its row.
    const ended = await tx.delete(verification).where(linkStands).returning({ id: verification.id });
    if (ended.length === 0) return refuse("used_or_replaced");
    await tx.delete(verification).where(eq(verification.id, row.id));
    return { ok: true, email };
  });
}
