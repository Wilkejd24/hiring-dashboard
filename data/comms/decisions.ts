import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import * as z from "zod";
import { person, user } from "@/data/core/schema";
import * as hiring from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { withinBusinessDays } from "./business-days";
import { BODY_TOO_LONG, SUBJECT_ONE_LINE, SUBJECT_TOO_LONG } from "./messages/refusals";
import {
  BODY_MAX_LENGTH,
  CHURCH_TIME_ZONE,
  decidedOutcomes,
  SUBJECT_MAX_LENGTH,
  type DecidedOutcome,
  type MessageStatus,
} from "./model";
import * as schema from "./schema";
import { noMessageStands } from "./no-message";
import { toldEvidenceTx } from "./told";

/**
 * Close the loop (story 5.4, E05-REQ-32..39, OKR-2, AD-29). Each `…Tx`
 * operation takes an open transaction and checks no app-role permission:
 * callers reach them through `data/access/messages.ts` and `data/access/roles.ts`.
 *
 * A decided application has the outcome Declined or Hired (Withdrew needs no
 * decision message, D9), unless it was imported already decided (E05-REQ-46).
 * It is told when it has a Sent decision message or a logged contact marked as
 * the decision (D8) recorded on or after its current decision (E05-REQ-42,
 * `./told.ts`), whenever that contact was dated. A Failed or Sending decision
 * message does not tell (E05-REQ-31). One chosen to be sent nothing (`./no-message.ts`) is not told, and is not
 * waiting to be.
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
  /** A decision message may or may not have gone: Sending 10 minutes or more, or Failed with no answer. */
  unconfirmed: boolean;
  /** Chosen to be sent nothing, and not told since. */
  byChoice: boolean;
};

/**
 * E05-REQ-46: an imported application decided before (or as) it was imported
 * was told outside the dashboard: it is left out of the readout and the batch.
 * One reopened and decided again after the import counts like any other.
 */
const notImportedDecided = sql`not (${hiring.application.origin} = 'imported' and ${hiring.application.decidedAt} <= ${hiring.application.createdAt})`;

async function decisionStates(tx: Tx, where: ReturnType<typeof and>, now: Date): Promise<DecisionState[]> {
  const rows = (await tx
    .select({
      applicationId: hiring.application.id,
      personName: person.name,
      email: person.email,
      outcome: hiring.application.outcome,
      decidedAt: hiring.application.decidedAt,
      noMessageAt: hiring.application.noMessageAt,
    })
    .from(hiring.application)
    .innerJoin(person, eq(person.id, hiring.application.personId))
    .where(and(where, inArray(hiring.application.outcome, [...decidedOutcomes]), notImportedDecided))
    .orderBy(asc(person.name), asc(hiring.application.id))) as (DecidedRow & { noMessageAt: Date | null })[];
  if (rows.length === 0) return [];
  const evidence = await toldEvidenceTx(
    tx,
    rows.map((r) => r.applicationId),
    now,
  );
  return rows.map(({ noMessageAt, ...r }) => {
    const e = evidence.get(r.applicationId);
    return { ...r, toldOn: e?.toldOn ?? null, sending: e?.sending ?? false, unconfirmed: e?.unconfirmed ?? false, byChoice: !e?.toldOn && noMessageStands({ ...r, noMessageAt }) };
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
   * A decision message is not confirmed (it may have been delivered: stuck
   * Sending, or Failed with no answer). The batch lists it but can't send to it
   * (E05-REQ-44): the profile is where it is confirmed and sent again.
   */
  unconfirmed: boolean;
};

/**
 * E05-REQ-32, 39: the role's Declined and Hired applications (archived people
 * left out, E06-REQ-28) with no Sent
 * decision message and no logged decision, by name. One with a decision
 * message Sending for under 10 minutes is left out too (a send is under way);
 * one Sending for longer is listed, marked `unconfirmed` (never sent from the batch).
 */
export async function needsDecisionTx(tx: Tx, roleId: string | readonly string[], now: Date = new Date()): Promise<DecisionRecipient[]> {
  const roleIds = typeof roleId === "string" ? [roleId] : [...roleId];
  if (roleIds.length === 0) return [];
  const states = await decisionStates(tx, and(inArray(hiring.application.roleId, roleIds), isNull(person.archivedAt)), now);
  return states
    .filter((s) => s.toldOn === null && !s.sending && !s.byChoice)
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
  | { needs: false; reason: "not_in_role" | "not_decided" | "already_told" | "by_choice" | "sending" | "unconfirmed" };

/**
 * E05-REQ-39 for one application of a batch, read just before its send (the
 * caller holds the application row locked): still in the role, still with
 * the batch's outcome, not told since the screen loaded, no decision message
 * Sending under 10 minutes old, and none unconfirmed (Sending 10 minutes or
 * more, E05-REQ-44: only the profile sends again, story 6.10).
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
  if (state.byChoice) return { needs: false, reason: "by_choice" };
  if (state.sending) return { needs: false, reason: "sending" };
  if (state.unconfirmed) return { needs: false, reason: "unconfirmed" };
  return { needs: true, personName: state.personName, email: state.email };
}

/** OKR-2, E05-REQ-33: the role page's decision readout. */
export type DecisionReadout = {
  /** Declined or Hired applications (Withdrew left out, D9; imported already decided left out, E05-REQ-46; `byChoice` left out). */
  decided: number;
  /** Of those, told for their current decision by a Sent decision message or a logged decision (E05-REQ-42). */
  told: number;
  /** Of those told, told within 5 business days of the decision (AD-29). */
  toldWithin: number;
  /** Not told and not being sent one now: the batch screen's list (`needsDecisionTx`). */
  waiting: number;
  /** Declined and chosen to be sent nothing, when there are any: in neither number above. */
  byChoice?: number;
};

/**
 * OKR-2, E05-REQ-33, AD-29: decided applications, how many were told, and how
 * many within 5 business days (Monday to Friday, America/Chicago) of
 * `decided_at`. Told is the earlier of the first Sent decision message and the
 * first logged decision recorded for the current decision (its date counts as
 * the end of that day). A logged decision recorded after the outcome but dated
 * before it counts as told within. Archived people are left out (E06-REQ-28).
 */
export async function decisionReadoutTx(tx: Tx, roleId: string, now: Date = new Date()): Promise<DecisionReadout> {
  const all = await decisionStates(tx, and(eq(hiring.application.roleId, roleId), isNull(person.archivedAt)), now);
  const states = all.filter((s) => !s.byChoice);
  const told = states.filter((s) => s.toldOn !== null);
  return {
    decided: states.length,
    told: told.length,
    toldWithin: told.filter((s) => withinBusinessDays(s.decidedAt, s.toldOn as string, DECISION_BUSINESS_DAYS, CHURCH_TIME_ZONE)).length,
    waiting: states.filter((s) => s.toldOn === null && !s.sending).length,
    ...(all.length > states.length ? { byChoice: all.length - states.length } : {}),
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
export async function messageOwnerTx(
  tx: Tx,
  messageId: string,
): Promise<{ applicationId: string; status: MessageStatus; batchId: string | null; sendAfter: Date | null } | null> {
  const [row] = await tx
    .select({ applicationId: schema.message.applicationId, status: schema.message.status, batchId: schema.message.batchId, sendAfter: schema.message.sendAfter })
    .from(schema.message)
    .where(eq(schema.message.id, messageId));
  return row ?? null;
}
