import { and, asc, eq, gt, inArray, isNull, lte, min } from "drizzle-orm";
import * as z from "zod";
import { person, user } from "@/src/core/schema";
import * as hiring from "@/src/hiring/schema";
import type { Tx } from "@/src/platform/db";
import { withinBusinessDays } from "./business-days";
import { BODY_TOO_LONG, SUBJECT_ONE_LINE, SUBJECT_TOO_LONG } from "./messages";
import {
  BODY_MAX_LENGTH,
  CHURCH_TIME_ZONE,
  churchDate,
  decidedOutcomes,
  STALE_SENDING_MS,
  SUBJECT_MAX_LENGTH,
  type DecidedOutcome,
  type MessageStatus,
} from "./model";
import * as schema from "./schema";

/**
 * Close the loop (story 5.4, E05-REQ-32..39, OKR-2, AD-29). Each `…Tx`
 * operation takes an open transaction and checks no app-role permission:
 * callers reach them through `src/access/messages.ts` and `src/access/roles.ts`.
 *
 * A decided application has the outcome Declined or Hired (Withdrew needs no
 * decision message, D9). It is told when it has a Sent decision message or a
 * logged contact marked as the decision (D8), whenever that contact was
 * dated. A Failed or Sending decision message does not tell (E05-REQ-31).
 */

/** OKR-2: told within this many business days of the decision. */
export const DECISION_BUSINESS_DAYS = 5;

export { decidedOutcomes, type DecidedOutcome };

type DecidedRow = {
  applicationId: string;
  personName: string;
  email: string | null;
  outcome: DecidedOutcome;
  decidedAt: Date;
};

type DecisionState = DecidedRow & {
  /** The church date the candidate was first told, or null. */
  toldOn: string | null;
  /** A decision message is Sending and under 10 minutes old (another send is under way). */
  sending: boolean;
  /** A decision message has been Sending for 10 minutes or more: it may or may not have gone. */
  unconfirmed: boolean;
};

async function decisionStates(tx: Tx, where: ReturnType<typeof and>, now: Date): Promise<DecisionState[]> {
  const rows = (await tx
    .select({
      applicationId: hiring.application.id,
      personName: person.name,
      email: person.email,
      outcome: hiring.application.outcome,
      decidedAt: hiring.application.decidedAt,
    })
    .from(hiring.application)
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(and(where, inArray(hiring.application.outcome, [...decidedOutcomes])))
    .orderBy(asc(person.name), asc(hiring.application.id))) as DecidedRow[];
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.applicationId);
  // One after the other: a transaction is one connection.
  const sent = await tx
    .select({ applicationId: schema.message.applicationId, at: min(schema.message.sentAt) })
    .from(schema.message)
    .where(and(inArray(schema.message.applicationId, ids), eq(schema.message.kind, "decision"), eq(schema.message.status, "sent")))
    .groupBy(schema.message.applicationId);
  const logged = await tx
    .select({ applicationId: schema.loggedContact.applicationId, on: min(schema.loggedContact.contactedOn) })
    .from(schema.loggedContact)
    .where(and(inArray(schema.loggedContact.applicationId, ids), eq(schema.loggedContact.isDecision, true)))
    .groupBy(schema.loggedContact.applicationId);
  const sending = await tx
    .selectDistinct({ applicationId: schema.message.applicationId })
    .from(schema.message)
    .where(
      and(
        inArray(schema.message.applicationId, ids),
        eq(schema.message.kind, "decision"),
        eq(schema.message.status, "sending"),
        gt(schema.message.updatedAt, new Date(now.getTime() - STALE_SENDING_MS)),
      ),
    );
  const stale = await tx
    .selectDistinct({ applicationId: schema.message.applicationId })
    .from(schema.message)
    .where(
      and(
        inArray(schema.message.applicationId, ids),
        eq(schema.message.kind, "decision"),
        eq(schema.message.status, "sending"),
        lte(schema.message.updatedAt, new Date(now.getTime() - STALE_SENDING_MS)),
      ),
    );
  const unconfirmed = new Set(stale.map((s) => s.applicationId));
  const sentOn = new Map(sent.filter((s) => s.at).map((s) => [s.applicationId, churchDate(s.at as Date)]));
  const loggedOn = new Map(logged.filter((l) => l.on).map((l) => [l.applicationId, l.on as string]));
  const pending = new Set(sending.map((s) => s.applicationId));
  return rows.map((r) => {
    // The earlier of the first Sent decision's date and the first logged decision's date (ISO dates compare as text).
    const told = [sentOn.get(r.applicationId), loggedOn.get(r.applicationId)].filter((d): d is string => !!d).sort()[0] ?? null;
    return { ...r, toldOn: told, sending: pending.has(r.applicationId), unconfirmed: unconfirmed.has(r.applicationId) };
  });
}

/** One application that still needs a decision message (E05-REQ-32). */
export type DecisionRecipient = {
  applicationId: string;
  personName: string;
  hasEmail: boolean;
  outcome: DecidedOutcome;
  decidedAt: Date;
  /**
   * A decision message has been Sending for 10 minutes or more (not confirmed:
   * it may have been delivered). The batch lists it unticked.
   */
  unconfirmed: boolean;
};

/**
 * E05-REQ-32, 39: the role's Declined and Hired applications (archived people
 * left out, E06-REQ-28) with no Sent
 * decision message and no logged decision, by name. One with a decision
 * message Sending for under 10 minutes is left out too (a send is under way);
 * one Sending for longer is listed, marked `unconfirmed`.
 */
export async function needsDecisionTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<DecisionRecipient[]> {
  const states = await decisionStates(tx, and(eq(hiring.application.roleId, roleId), isNull(person.archivedAt)), now);
  return states
    .filter((s) => s.toldOn === null && !s.sending)
    .map((s) => ({
      applicationId: s.applicationId,
      personName: s.personName,
      hasEmail: !!s.email,
      outcome: s.outcome,
      decidedAt: s.decidedAt,
      unconfirmed: s.unconfirmed,
    }));
}

/** Why one application is not sent a decision message by a batch right now. */
export type DecisionCheck =
  | { needs: true; personName: string; email: string | null }
  | { needs: false; reason: "not_in_role" | "not_decided" | "already_told" | "sending" };

/**
 * E05-REQ-39 for one application of a batch, read just before its send (the
 * caller holds the application row locked): still in the role, still with
 * the batch's outcome, not told since the screen loaded and no decision
 * message Sending under 10 minutes old.
 */
export async function checkDecisionTx(
  tx: Tx,
  roleId: string,
  applicationId: string,
  outcome: DecidedOutcome,
  now: Date = new Date(),
): Promise<DecisionCheck> {
  const [app] = await tx
    .select({ roleId: hiring.application.roleId })
    .from(hiring.application)
    .where(eq(hiring.application.id, applicationId))
    .for("update");
  if (!app || app.roleId !== roleId) return { needs: false, reason: "not_in_role" };
  const [state] = await decisionStates(tx, eq(hiring.application.id, applicationId), now);
  if (!state || state.outcome !== outcome) return { needs: false, reason: "not_decided" };
  if (state.toldOn !== null) return { needs: false, reason: "already_told" };
  if (state.sending) return { needs: false, reason: "sending" };
  return { needs: true, personName: state.personName, email: state.email };
}

/** OKR-2, E05-REQ-33: the role page's decision readout. */
export type DecisionReadout = {
  /** Declined or Hired applications (Withdrew left out, D9). */
  decided: number;
  /** Of those, told by a Sent decision message or a logged decision. */
  told: number;
  /** Of those told, told within 5 business days of the decision (AD-29). */
  toldWithin: number;
  /** Not told and not being sent one now: the batch screen's list (`needsDecisionTx`). */
  waiting: number;
};

/**
 * OKR-2, E05-REQ-33, AD-29: decided applications, how many were told, and how
 * many within 5 business days (Monday to Friday, America/Chicago) of
 * `decided_at`. Told is the earlier of the first Sent decision message and the
 * first logged decision (its date counts as the end of that day). A logged
 * decision dated before the outcome counts as told within. Archived people
 * are left out (E06-REQ-28).
 */
export async function decisionReadoutTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<DecisionReadout> {
  const states = await decisionStates(tx, and(eq(hiring.application.roleId, roleId), isNull(person.archivedAt)), now);
  const told = states.filter((s) => s.toldOn !== null);
  return {
    decided: states.length,
    told: told.length,
    toldWithin: told.filter((s) => withinBusinessDays(s.decidedAt, s.toldOn as string, DECISION_BUSINESS_DAYS, CHURCH_TIME_ZONE)).length,
    waiting: states.filter((s) => s.toldOn === null && !s.sending).length,
  };
}

/** The batch screen's role, the sender's name (for `{sender name}`) and the active decision templates. */
export type DecisionBatchContext = {
  role: { id: string; title: string; status: string };
  senderName: string;
  templates: { id: string; name: string; subject: string; body: string }[];
};

/** Null when the role is unknown. */
export async function decisionBatchContextTx(tx: Tx, roleId: string, senderUserId: string): Promise<DecisionBatchContext | null> {
  const [role] = await tx
    .select({ id: hiring.role.id, title: hiring.role.title, status: hiring.role.status })
    .from(hiring.role)
    .where(eq(hiring.role.id, roleId));
  if (!role) return null;
  const [sender] = await tx.select({ name: user.name }).from(user).where(eq(user.id, senderUserId));
  const templates = await tx
    .select({ id: schema.messageTemplate.id, name: schema.messageTemplate.name, subject: schema.messageTemplate.subject, body: schema.messageTemplate.body })
    .from(schema.messageTemplate)
    .where(and(eq(schema.messageTemplate.kind, "decision"), isNull(schema.messageTemplate.retiredAt)))
    .orderBy(asc(schema.messageTemplate.name));
  return { role, senderName: sender?.name ?? "", templates };
}

export const MAX_BATCH = 100;
export const BATCH_TOO_BIG = "Send to 100 or fewer at once.";

/**
 * E05-REQ-34..36: what the batch screen sends. The subject and body are the
 * shared edit, still holding the allowed fill-ins (filled per recipient on the
 * server). `recipients` are the ticked ones with an email address, all with
 * `outcome` (one batch per outcome), each with the message id the screen made
 * for it when it loaded (a second Send of the same screen records and sends
 * nothing new). At most 100.
 */
export const decisionBatchSchema = z.object({
  outcome: z.enum(decidedOutcomes, { error: "Choose Declined or Hired." }),
  templateId: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.uuid({ error: "Choose a template." }).nullable()),
  subject: z
    .string({ error: "Enter a subject." })
    .trim()
    .min(1, { error: "Enter a subject." })
    .max(SUBJECT_MAX_LENGTH, { error: SUBJECT_TOO_LONG })
    .refine((v) => !/[\r\n]/.test(v), { error: SUBJECT_ONE_LINE }),
  body: z.string({ error: "Write the message." }).trim().min(1, { error: "Write the message." }).max(BODY_MAX_LENGTH, { error: BODY_TOO_LONG }),
  recipients: z
    .array(z.object({ applicationId: z.uuid(), messageId: z.uuid() }), { error: "Reload the page and try again." })
    .min(1, { error: "Tick at least one candidate." })
    .max(MAX_BATCH, { error: BATCH_TOO_BIG })
    .refine((list) => new Set(list.map((r) => r.applicationId)).size === list.length && new Set(list.map((r) => r.messageId)).size === list.length, {
      error: "Reload the page and try again.",
    }),
});
export type DecisionBatchInput = z.infer<typeof decisionBatchSchema>;

/** Decision messages are for ended roles only (D5). */
export const ROLE_NOT_ENDED = "Decision messages are sent after a role is filled or closed.";
export const isEndedRole = (status: string) => status === "filled" || status === "closed";

/** A message id the batch screen made: which application it was recorded for, and its status; null when unused. */
export async function messageOwnerTx(tx: Tx, messageId: string): Promise<{ applicationId: string; status: MessageStatus } | null> {
  const [row] = await tx
    .select({ applicationId: schema.message.applicationId, status: schema.message.status })
    .from(schema.message)
    .where(eq(schema.message.id, messageId));
  return row ?? null;
}
