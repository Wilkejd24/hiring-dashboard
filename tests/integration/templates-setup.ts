// Shared setup for the message template tests.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, expect } from "vitest";

/**
 * Story 5.2 (E05-REQ-18..23, 40, INV-9): keep the message templates. Email
 * goes to the capture transport; tests never reach Resend.
 */

export const { isAccessRefused } = await import("@/data/access");

export const {
  createTemplate,
  draftMessage,
  listAllTemplates,
  listMessageTemplates,
  listMessages,
  restoreTemplate,
  retireTemplate,
  sendMessage,
  updateTemplate,
} = await import("@/data/access/messages");

export const { messageTemplate } = await import("@/data/comms/schema");

export const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");

export const { unknownFillIns } = await import("@/data/comms/fill-ins");

export const { templateFieldErrors } = await import("@/data/comms/template-schema");

export const { getDb } = await import("@/data/platform/db");

export const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, resetDatabase } = await import("./helpers");

export const NEXT_STEP = STARTER_TEMPLATES.find((t) => t.name === "Next step")!;

export const ENUMS = new Set(["update", "decision", "message.send"]);

export const DUPLICATE = "A template with this name already exists.";

export const INVITE = {
  name: "Interview invite",
  kind: "update",
  subject: "An interview for {role title}",
  body: "Hi {first name},\n\nWe'd like to invite you to an interview.\n\n{sender name}",
};

export async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, role, sam };
}

export const templateEvents = async () => (await auditEvents()).filter((e) => e.action.startsWith("message_template."));

export const row = async (id: string) => (await getDb().select().from(messageTemplate).where(eq(messageTemplate.id, id)))[0];

export const nextStepInput = (changes: Partial<typeof INVITE> = {}) => ({ name: NEXT_STEP.name, kind: NEXT_STEP.kind, subject: NEXT_STEP.subject, body: NEXT_STEP.body, ...changes });

/**
 * Runs `save` while another transaction holds an uncommitted template named
 * `name`: the check can't see it, so the save's write waits on the unique
 * index. Commits only once that wait shows in pg_locks (a lock not granted).
 */
export async function raceUncommittedName<T>(name: string, save: () => Promise<T>): Promise<T> {
  let racing: Promise<T> | undefined;
  await ownerDb().transaction(async (tx) => {
    await tx.insert(messageTemplate).values({ id: uuidv7(), name, kind: "update", subject: "S", body: "B" });
    racing = save();
    await expect
      .poll(
        async () => {
          const result = await ownerDb().execute(
            sql`SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted`,
          );
          return (result.rows[0] as { waiting: number }).waiting;
        },
        { timeout: 10_000, interval: 20 },
      )
      .toBeGreaterThan(0);
  });
  return racing!;
}

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
  });
}
