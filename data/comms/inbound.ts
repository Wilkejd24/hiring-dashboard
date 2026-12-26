import { and, asc, count, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { person, user, type AppRole } from "@/data/core/schema";
import { can, type Access } from "@/data/identity/permissions";
import { accessColumns, whoCan } from "@/data/identity/who-can";
import * as hiring from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import type { ReplyFile } from "./model";
import * as schema from "./schema";

/**
 * Candidate replies by email (Epic 16, story 3): the private reply addresses, the replies, and the counts behind the
 * daily limits. No permission is checked: callers reach this through `data/access/`.
 */

/** Forwards to the normal mailbox in 24 hours. The service allows 100 emails a day, received ones included. */
export const FORWARDS_PER_DAY = 20;
/** Replies kept for one application in 24 hours, and how many of them are also emailed to staff. */
export const REPLIES_PER_APPLICATION_PER_DAY = 30;
export const COPIES_PER_APPLICATION_PER_DAY = 10;
/** How long the "not forwarded" notice stays up. */
export const NOT_FORWARDED_DAYS = 7;

const DAY_MS = 86_400_000;
const DOMAIN = /^(?=.{4,200}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/** The domain that receives mail, or null when receiving is not set up. */
export function inboundDomain(env: Record<string, string | undefined> = process.env): string | null {
  const domain = env.EMAIL_INBOUND_DOMAIN?.trim().toLowerCase();
  return domain && DOMAIN.test(domain) ? domain : null;
}

/** Whether new messages get a private reply address: every setting it needs is there. Otherwise all is as before. */
export function repliesOn(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(inboundDomain(env) && env.RESEND_INBOUND_API_KEY && env.EMAIL_REPLY_TO?.trim() && env.EMAIL_WEBHOOK_SECRET);
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

/** 26 characters, 130 random bits. */
function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(26)), (b) => ALPHABET[b & 31]).join("");
}

/** The reply address of this conversation, made on first use; null when receiving is not set up. */
export async function replyAddressTx(tx: Tx, applicationId: string, userId: string | null): Promise<string | null> {
  if (!repliesOn()) return null;
  const same = and(eq(schema.replyAddress.applicationId, applicationId), userId ? eq(schema.replyAddress.userId, userId) : isNull(schema.replyAddress.userId));
  await tx.insert(schema.replyAddress).values({ token: newToken(), applicationId, userId }).onConflictDoNothing();
  const [row] = await tx.select({ token: schema.replyAddress.token }).from(schema.replyAddress).where(same);
  return `r-${row.token}@${inboundDomain()}`;
}

export type Conversation = {
  applicationId: string;
  roleId: string;
  userId: string | null;
  archived: boolean;
  candidateName: string;
  candidateEmail: string | null;
  roleTitle: string;
};

/** The conversation a token belongs to; null for a token nobody holds (never issued, or its application was deleted). */
export async function conversationTx(tx: Tx, token: string): Promise<Conversation | null> {
  const [row] = await tx
    .select({
      applicationId: schema.replyAddress.applicationId,
      roleId: hiring.application.roleId,
      userId: schema.replyAddress.userId,
      archivedAt: person.archivedAt,
      candidateName: person.name,
      candidateEmail: person.email,
      roleTitle: hiring.role.title,
    })
    .from(schema.replyAddress)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.replyAddress.applicationId))
    .innerJoin(hiring.role, eq(hiring.role.id, hiring.application.roleId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(eq(schema.replyAddress.token, token));
  if (!row) return null;
  const { archivedAt, ...rest } = row;
  return { ...rest, archived: archivedAt !== null };
}

/** Who the application is, for the staff copy of a reply. */
export async function applicationContactTx(tx: Tx, applicationId: string) {
  const [row] = await tx
    .select({
      roleId: hiring.application.roleId,
      archivedAt: person.archivedAt,
      candidateName: person.name,
      candidateEmail: person.email,
      roleTitle: hiring.role.title,
    })
    .from(hiring.application)
    .innerJoin(hiring.role, eq(hiring.role.id, hiring.application.roleId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(eq(hiring.application.id, applicationId));
  if (!row) return null;
  const { archivedAt, ...rest } = row;
  return { ...rest, archived: archivedAt !== null };
}

/** A staff member while they can still sign in and view candidates (story 19.1); null otherwise. */
export async function activeStaffTx(tx: Tx, userId: string): Promise<({ userId: string; email: string } & Access) | null> {
  const [row] = await tx.select({ email: user.email, active: user.active, ...accessColumns }).from(user).where(eq(user.id, userId));
  if (!row?.active || !can(row, "candidate.view")) return null;
  const { active: _, ...rest } = row;
  return { userId, ...rest };
}

/**
 * Who hears about a reply in the writer's place: the role's hiring lead, then the admins (who see every role), oldest
 * account first. Callers still check that each may see the candidate.
 */
export async function standInsTx(tx: Tx, roleId: string): Promise<{ limited: boolean; userIds: string[] }> {
  const [role] = await tx.select({ lead: hiring.role.hiringLeadId, limited: hiring.role.limitedToTeam }).from(hiring.role).where(eq(hiring.role.id, roleId));
  const admins = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(whoCan("role.view_all"), eq(user.active, true)))
    .orderBy(asc(user.createdAt), asc(user.id));
  return { limited: role?.limited ?? false, userIds: [...(role?.lead ? [role.lead] : []), ...admins.map((a) => a.id)] };
}

/** `pending`: seen, not dealt with yet (the service is asked to send it again). `forwarding`: a forward slot is taken. */
export type InboundOutcome = "pending" | "forwarding" | "reply" | "forwarded" | "not_forwarded" | "dropped";

export async function inboundSeenTx(tx: Tx, providerEmailId: string): Promise<InboundOutcome | null> {
  const [row] = await tx.select({ outcome: schema.inboundEmail.outcome }).from(schema.inboundEmail).where(eq(schema.inboundEmail.providerEmailId, providerEmailId));
  return (row?.outcome as InboundOutcome | undefined) ?? null;
}

/** Sets what was done with this email. A finished outcome is never changed. */
export async function recordInboundTx(tx: Tx, providerEmailId: string, outcome: InboundOutcome, now: Date): Promise<void> {
  await tx
    .insert(schema.inboundEmail)
    .values({ providerEmailId, outcome, receivedAt: now })
    .onConflictDoUpdate({
      target: schema.inboundEmail.providerEmailId,
      set: { outcome },
      setWhere: inArray(schema.inboundEmail.outcome, ["pending", "forwarding"]),
    });
}

/**
 * Takes one of the day's forwards before anything is sent, so deliveries arriving together can't all get past the
 * limit. False when none is left. The lock lasts until the transaction ends.
 */
export async function takeForwardSlotTx(tx: Tx, providerEmailId: string, now: Date): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('inbound_forward'))`);
  const [row] = await tx
    .select({ n: count() })
    .from(schema.inboundEmail)
    .where(
      and(
        inArray(schema.inboundEmail.outcome, ["forwarded", "forwarding"]),
        ne(schema.inboundEmail.providerEmailId, providerEmailId),
        gte(schema.inboundEmail.receivedAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if (row.n >= FORWARDS_PER_DAY) return false;
  await recordInboundTx(tx, providerEmailId, "forwarding", now);
  return true;
}

/**
 * Emails that never reached the normal mailbox lately: past the daily limit or refused, and those still unfinished a
 * day after they arrived (the service stops trying after about that long).
 */
export async function notForwardedTx(tx: Tx, now: Date): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(schema.inboundEmail)
    .where(
      and(
        gte(schema.inboundEmail.receivedAt, new Date(now.getTime() - NOT_FORWARDED_DAYS * DAY_MS)),
        or(
          eq(schema.inboundEmail.outcome, "not_forwarded"),
          and(inArray(schema.inboundEmail.outcome, ["pending", "forwarding"]), lte(schema.inboundEmail.receivedAt, new Date(now.getTime() - DAY_MS))),
        ),
      ),
    );
  return row.n;
}

/** Replies kept for the application in the 24 hours up to `now`. */
export async function repliesTodayTx(tx: Tx, applicationId: string, now: Date): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(schema.messageReply)
    .where(
      and(
        eq(schema.messageReply.applicationId, applicationId),
        gte(schema.messageReply.receivedAt, new Date(now.getTime() - DAY_MS)),
        lte(schema.messageReply.receivedAt, now),
      ),
    );
  return row.n;
}

export type NewReply = {
  applicationId: string;
  userId: string | null;
  providerEmailId: string;
  fromEmail: string;
  subject: string;
  body: string;
  automatic: boolean;
  files: ReplyFile[];
  receivedAt: Date;
};

export async function insertReplyTx(tx: Tx, reply: NewReply): Promise<string> {
  const id = uuidv7();
  await tx.insert(schema.messageReply).values({ id, ...reply });
  return id;
}

export async function replyByProviderIdTx(tx: Tx, providerEmailId: string) {
  const [row] = await tx.select().from(schema.messageReply).where(eq(schema.messageReply.providerEmailId, providerEmailId));
  return row ?? null;
}

export async function markCopySentTx(tx: Tx, replyId: string, now: Date): Promise<void> {
  await tx.update(schema.messageReply).set({ copySentAt: now }).where(eq(schema.messageReply.id, replyId));
}

export type ReplyItem = {
  id: string;
  fromEmail: string;
  /** The address is not the one on file: worth a second look. */
  otherAddress: boolean;
  subject: string;
  body: string;
  automatic: boolean;
  files: ReplyFile[];
  receivedAt: Date;
  /** Nobody had opened it before this read. */
  isNew: boolean;
};

/** The application's replies, newest first. `open` marks them opened (the person is looking at them). */
export async function openRepliesTx(tx: Tx, applicationId: string, open: boolean, now: Date = new Date()): Promise<ReplyItem[]> {
  const rows = await tx
    .select({ reply: schema.messageReply, email: person.email })
    .from(schema.messageReply)
    .innerJoin(hiring.application, eq(hiring.application.id, schema.messageReply.applicationId))
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(eq(schema.messageReply.applicationId, applicationId))
    .orderBy(desc(schema.messageReply.receivedAt), desc(schema.messageReply.id));
  const unopened = rows.filter((r) => !r.reply.openedAt).map((r) => r.reply.id);
  if (open && unopened.length > 0) {
    await tx.update(schema.messageReply).set({ openedAt: now }).where(inArray(schema.messageReply.id, unopened));
  }
  return rows.map(({ reply, email }) => ({
    id: reply.id,
    fromEmail: reply.fromEmail,
    otherAddress: reply.fromEmail.toLowerCase() !== (email ?? "").toLowerCase(),
    subject: reply.subject,
    body: reply.body,
    automatic: reply.automatic,
    files: reply.files,
    receivedAt: reply.receivedAt,
    isNew: !reply.openedAt && !reply.automatic,
  }));
}

/** Of these applications, those with a reply nobody has opened (automatic answers don't count). */
export async function unopenedReplyApplicationsTx(tx: Tx, applicationIds: string[]): Promise<Set<string>> {
  if (applicationIds.length === 0) return new Set();
  const rows = await tx
    .selectDistinct({ applicationId: schema.messageReply.applicationId })
    .from(schema.messageReply)
    .where(and(inArray(schema.messageReply.applicationId, applicationIds), isNull(schema.messageReply.openedAt), sql`not ${schema.messageReply.automatic}`));
  return new Set(rows.map((r) => r.applicationId));
}

/** Of these applications, those with a send-later message that was held back and is waiting for a person. */
export async function heldMessageApplicationsTx(tx: Tx, applicationIds: string[]): Promise<Set<string>> {
  if (applicationIds.length === 0) return new Set();
  const rows = await tx
    .selectDistinct({ applicationId: schema.message.applicationId })
    .from(schema.message)
    .where(and(inArray(schema.message.applicationId, applicationIds), eq(schema.message.status, "scheduled"), sql`${schema.message.heldReason} is not null`));
  return new Set(rows.map((r) => r.applicationId));
}
