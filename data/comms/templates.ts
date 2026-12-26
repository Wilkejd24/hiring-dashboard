import { and, asc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { HiringInputError } from "@/data/hiring/errors";
import { fillInValues, fillTemplate, unfilledFillIns } from "./fill-ins";
import type { Tx } from "@/data/platform/db";
import { isFixedTemplateKind, type TemplateKind } from "./model";
import * as schema from "./schema";
import { STARTER_TEMPLATES } from "./starter-templates";
import { DUPLICATE_TEMPLATE_NAME, type TemplateInput } from "./template-schema";

/**
 * Keeping the message templates (E05-REQ-18..23, story 5.2). Each `…Tx`
 * operation takes an open transaction and checks no app-role permission:
 * callers reach them through `data/access/messages.ts`. Templates are never
 * deleted (E05-REQ-19); a retired one is not offered when sending
 * (`listTemplatesTx` in `./messages`). Sent messages keep their own text.
 */

export {
  DUPLICATE_TEMPLATE_NAME,
  TEMPLATE_NAME_MAX_LENGTH,
  templateFieldErrors,
  templateSchema,
  unknownFillInMessage,
  type TemplateInput,
} from "./template-schema";

export const templateIdSchema = z.uuid();

export const TEMPLATE_GONE = "This template isn't available. Reload the page.";
export const TEMPLATE_CHANGED = "This template changed since you opened it. Reload the page.";

/**
 * Two editors: a save carries the `updatedAt` (ISO) the editor opened; under
 * the row lock, a template changed since then is refused, so a later save
 * never silently overwrites an earlier one. Omitted: no check.
 */
function assertUnchangedSince(current: TemplateItem, expectedUpdatedAt: string | undefined): void {
  if (expectedUpdatedAt !== undefined && current.updatedAt.toISOString() !== expectedUpdatedAt) {
    throw new HiringInputError("invalid_input", TEMPLATE_CHANGED);
  }
}

export type TemplateItem = {
  id: string;
  name: string;
  kind: TemplateKind;
  subject: string;
  body: string;
  retiredAt: Date | null;
  updatedAt: Date;
};

const columns = {
  id: schema.messageTemplate.id,
  name: schema.messageTemplate.name,
  kind: schema.messageTemplate.kind,
  subject: schema.messageTemplate.subject,
  body: schema.messageTemplate.body,
  retiredAt: schema.messageTemplate.retiredAt,
  updatedAt: schema.messageTemplate.updatedAt,
};

// The table's CHECK allows only update, decision and welcome.
const asItem = (row: { kind: string } & Omit<TemplateItem, "kind">): TemplateItem => ({ ...row, kind: row.kind as TemplateKind });

/** Every template for the Templates page: active ones first (updates, then decisions, by name), then retired ones by name. */
export async function listAllTemplatesTx(tx: Tx): Promise<TemplateItem[]> {
  const active = await tx
    .select(columns)
    .from(schema.messageTemplate)
    .where(isNull(schema.messageTemplate.retiredAt))
    .orderBy(asc(schema.messageTemplate.kind), asc(schema.messageTemplate.name));
  const retired = await tx
    .select(columns)
    .from(schema.messageTemplate)
    .where(isNotNull(schema.messageTemplate.retiredAt))
    .orderBy(asc(schema.messageTemplate.name));
  return [...active, ...retired].map(asItem);
}

async function templateTx(tx: Tx, id: string, lock = false): Promise<TemplateItem | null> {
  if (!templateIdSchema.safeParse(id).success) return null;
  const query = tx.select(columns).from(schema.messageTemplate).where(eq(schema.messageTemplate.id, id));
  const [row] = lock ? await query.for("update") : await query;
  return row ? asItem(row) : null;
}

/**
 * E05-REQ-23: refuses a name another template already has, whatever its case
 * (retired templates count). The unique index on `lower(name)` catches a race;
 * the data access layer answers it with the same message.
 */
async function assertNameFreeTx(tx: Tx, name: string, exceptId?: string): Promise<void> {
  const sameName = sql`lower(${schema.messageTemplate.name}) = lower(${name})`;
  const [taken] = await tx
    .select({ id: schema.messageTemplate.id })
    .from(schema.messageTemplate)
    .where(exceptId ? and(sameName, ne(schema.messageTemplate.id, exceptId)) : sameName);
  if (taken) throw new HiringInputError("invalid_input", DUPLICATE_TEMPLATE_NAME, { name: DUPLICATE_TEMPLATE_NAME });
}

/** E05-REQ-18: adds an active template. */
export async function createTemplateTx(tx: Tx, userId: string, input: TemplateInput): Promise<TemplateItem> {
  // The Welcome template is the one starter; Send welcome uses it, so another can't be added.
  if (isFixedTemplateKind(input.kind)) throw new HiringInputError("invalid_input", "Choose update or decision.", { kind: "Choose update or decision." });
  await assertNameFreeTx(tx, input.name);
  const now = new Date();
  const [row] = await tx
    .insert(schema.messageTemplate)
    .values({ id: uuidv7(), ...input, createdBy: userId, updatedBy: userId, createdAt: now, updatedAt: now })
    .returning(columns);
  return asItem(row);
}

export type TemplateChange = { template: TemplateItem; changed: boolean };

/**
 * E05-REQ-18: changes a template's name, kind, subject and body. The same
 * values return it unchanged (`changed: false`). Null when unknown. Messages
 * already sent keep their own text (E05-REQ-20); the next draft uses the new text.
 * `expectedUpdatedAt`: see `assertUnchangedSince`.
 */
export async function updateTemplateTx(
  tx: Tx,
  id: string,
  userId: string,
  input: TemplateInput,
  expectedUpdatedAt?: string,
): Promise<TemplateChange | null> {
  const current = await templateTx(tx, id, true);
  if (!current) return null;
  assertUnchangedSince(current, expectedUpdatedAt);
  // The Welcome template stays the Welcome template, and no other template becomes one.
  if (current.kind !== input.kind && (isFixedTemplateKind(current.kind) || isFixedTemplateKind(input.kind))) {
    throw new HiringInputError("invalid_input", "A template can't change to or from Welcome.", { kind: "A template can't change to or from Welcome." });
  }
  if (current.name === input.name && current.kind === input.kind && current.subject === input.subject && current.body === input.body) {
    return { template: current, changed: false };
  }
  await assertNameFreeTx(tx, input.name, id);
  const [row] = await tx
    .update(schema.messageTemplate)
    .set({ ...input, updatedBy: userId, updatedAt: new Date() })
    .where(eq(schema.messageTemplate.id, id))
    .returning(columns);
  return { template: asItem(row), changed: true };
}

/**
 * E05-REQ-19, 20: retires (no longer offered when sending) or restores a
 * template. Asking for the state it already has returns it unchanged. Null when unknown.
 */
export async function setTemplateRetiredTx(
  tx: Tx,
  id: string,
  userId: string,
  retired: boolean,
  expectedUpdatedAt?: string,
): Promise<TemplateChange | null> {
  const current = await templateTx(tx, id, true);
  if (!current) return null;
  assertUnchangedSince(current, expectedUpdatedAt);
  if ((current.retiredAt !== null) === retired) return { template: current, changed: false };
  const now = new Date();
  const [row] = await tx
    .update(schema.messageTemplate)
    .set({ retiredAt: retired ? now : null, updatedBy: userId, updatedAt: now })
    .where(eq(schema.messageTemplate.id, id))
    .returning(columns);
  return { template: asItem(row), changed: true };
}

/** Epic 8 stories 8.5, 8.7: the active Welcome (or Welcome reminder) template, newest first when there are several; null when none is active. */
export async function activeFixedTemplateTx(tx: Tx, kind: "welcome" | "welcome_reminder"): Promise<{ id: string; subject: string; body: string } | null> {
  const [row] = await tx
    .select({ id: schema.messageTemplate.id, subject: schema.messageTemplate.subject, body: schema.messageTemplate.body })
    .from(schema.messageTemplate)
    .where(and(eq(schema.messageTemplate.kind, kind), isNull(schema.messageTemplate.retiredAt)))
    .orderBy(sql`${schema.messageTemplate.updatedAt} desc`)
    .limit(1);
  return row ?? null;
}

export const activeWelcomeTemplateTx = (tx: Tx) => activeFixedTemplateTx(tx, "welcome");
export const activeWelcomeReminderTemplateTx = (tx: Tx) => activeFixedTemplateTx(tx, "welcome_reminder");

/**
 * Epic 8 stories 8.5, 8.7: puts the "Welcome" and "Welcome reminder" starter templates in place when never added. They are not
 * seeded by a migration (a new enum value can't be used in the transaction that adds it). Safe to call any time: the fixed id
 * and the unique name make a second insert do nothing, and a retired or edited template is left as it is.
 */
export async function ensureWelcomeTemplateTx(tx: Tx): Promise<void> {
  const starters = STARTER_TEMPLATES.filter((t) => isFixedTemplateKind(t.kind));
  for (const starter of starters) await tx.insert(schema.messageTemplate).values({ ...starter }).onConflictDoNothing();
}

/**
 * Epic 8 cleanup: why the daily reminder (or the Welcome email) can't go out from the template as it stands, in words
 * for staff: none active (retired), no `{welcome link}`, or braces that can't be filled in. Null when it can.
 */
export function welcomeTemplateProblem(name: string, template: { subject: string; body: string } | null): string | null {
  if (!template) return `There is no active ${name} template, so it can't be sent. Restore or add one.`;
  if (!template.body.includes("{welcome link}")) return `The ${name} template has no {welcome link}, so it can't be sent. Add it.`;
  const sample = fillInValues({ personName: "Sample Person", roleTitle: "Sample role", senderName: "Sample sender", startDate: "Monday, 1 January", welcomeLink: "https://example.org/link" });
  const open = [...unfilledFillIns(fillTemplate(template.subject, sample)), ...unfilledFillIns(fillTemplate(template.body, sample))];
  return open.length > 0 ? `The ${name} template has text in braces that can't be filled in (${[...new Set(open)].join(", ")}), so it can't be sent. Fix it.` : null;
}
