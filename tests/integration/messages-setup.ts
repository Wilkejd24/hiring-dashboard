// Shared setup for the message tests.

import { asc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, vi } from "vitest";

export const { COMMS_ACTOR, withAccess, isAccessRefused } = await import("@/data/access");

export const { getApplication, updateApplicant } = await import("@/data/access/candidates");

export const { draftMessage, listMessages, listMessageTemplates, queueSystemMessageTx, resendMessage, retryMessage, sendMessage, SystemMessageInputError } = await import(
  "@/data/access/messages"
);

export const { message, messageTemplate } = await import("@/data/comms/schema");

export const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");

export const { EmailRefusedError } = await import("@/data/platform/email");

export const { applicationHistory } = await import("@/data/hiring/schema");

export const { user } = await import("@/data/core/schema");

export const { getDb } = await import("@/data/platform/db");

export const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

export const APPLICATION_UPDATE = STARTER_TEMPLATES[0].id;

export const ENUMS = new Set(["update", "decision", "acknowledgment", "applicant_link", "step_sent", "sending", "sent", "failed", "refused", "unreachable", "message.send", "system"]);

export type Captured = { to: string; subject: string; text: string; html: string; replyTo?: string; idempotencyKey?: string };

export async function setup() {
  const hmRow = await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" });
  const hm = actorFor(hmRow);
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, hmRow, chad, role, sam };
}

export const EDITED = { templateId: APPLICATION_UPDATE, kind: "update", subject: "Your application, Sam", body: "Hi Sam,\n\nStill reviewing.\n\nJustin" };

/** One opened dialog's Send: its own message id. */
export const edited = () => ({ messageId: uuidv7(), ...EDITED });

/** A promise the test settles by hand. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

export async function messages() {
  return getDb().select().from(message).orderBy(asc(message.createdAt));
}

export async function historyOf(applicationId: string) {
  return getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId)).orderBy(asc(applicationHistory.occurredAt));
}

export async function captured(): Promise<Captured[]> {
  return (await readEmails()) as unknown as Captured[];
}

/** The mocks' state belongs to each test file, which hands it in. */
export function suiteHooks({ email }: { email: { override: null | (() => Promise<{ id: string | null }>) } }) {
  beforeEach(async () => {
    email.override = null;
    await resetDatabase();
    await clearEmails();
  });

  afterEach(() => {
    email.override = null;
    vi.restoreAllMocks();
  });
}
