// Shared setup for the decision tests.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, vi } from "vitest";

export const { listDecisionRecipients, listMessages, retryMessage, sendDecisionBatch, BATCH_TOO_BIG } = await import("@/data/access/messages");

export const { getRole } = await import("@/data/access/roles");

export const { withinBusinessDays } = await import("@/data/comms/business-days");

export const { loggedContact, message } = await import("@/data/comms/schema");

export const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");

export const { application, role } = await import("@/data/hiring/schema");

export const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

export const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;

export const APPLICATION_UPDATE = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;

export const WELCOME_ABOARD = STARTER_TEMPLATES.find((t) => t.name === "Welcome aboard")!;

export const ZONE = "America/Chicago";

/** Friday Dec 11, 2026, 4:00 PM in Chicago (CST, UTC−6). */
export const FRI = new Date("2026-12-11T22:00:00Z");

export const ENUMS = new Set(["decision", "declined", "hired", "sending", "sent", "failed", "refused", "message.send"]);

export type Actor = ReturnType<typeof actorFor>;

export async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm, "Youth Pastor");
  return { hm, chad, roleId: r.id };
}

export async function decided(hm: Actor, roleId: string, name: string, outcome: "declined" | "hired" | "withdrew" | null, opts: { email?: string | null; at?: Date } = {}) {
  const address = opts.email === undefined ? `${name.split(" ")[0].toLowerCase()}@example.org` : opts.email;
  const id = await addCandidateOk(hm, roleId, address ? { name, email: address } : { name });
  if (outcome) await ownerDb().update(application).set({ outcome, outcomeReason: "Reason", decidedAt: opts.at ?? FRI }).where(eq(application.id, id));
  return id;
}

export async function addMessage(applicationId: string, kind: "update" | "decision", status: "sent" | "failed" | "sending", at: Date) {
  const id = uuidv7();
  await ownerDb()
    .insert(message)
    .values({
      id,
      applicationId,
      kind,
      toEmail: "x@example.org",
      subject: "Hello",
      body: "Hi",
      status,
      idempotencyKey: id,
      sentAt: status === "sent" ? at : null,
      failure: status === "failed" ? "refused" : null,
      createdAt: at,
      updatedAt: at,
    });
  return id;
}

export async function logDecision(applicationId: string, userId: string, on: string, isDecision = true) {
  await ownerDb().insert(loggedContact).values({ id: uuidv7(), applicationId, contactedOn: on, way: "phone", note: null, isDecision, loggedBy: userId });
}

export async function fill(roleId: string) {
  await ownerDb().update(role).set({ status: "filled", attachmentCount: 0 }).where(eq(role.id, roleId));
}

export const batch = (
  recipients: { applicationId: string; messageId?: string }[],
  text: { subject?: string; body?: string; outcome?: "declined" | "hired"; templateId?: string } = {},
) => ({
  outcome: text.outcome ?? "declined",
  templateId: text.templateId ?? NOT_MOVING_FORWARD.id,
  subject: text.subject ?? "Your application for {role title}",
  body: text.body ?? "Hi {first name},\n\nThank you. We chose someone else for {role title}.\n\n{sender name}",
  recipients: recipients.map((r) => ({ applicationId: r.applicationId, messageId: r.messageId ?? uuidv7() })),
});

export const fast = { intervalMs: 0 };

export async function screenOf(actor: Actor, roleId: string, now?: Date) {
  const screen = await listDecisionRecipients(actor, roleId, now);
  if (!screen || screen === "not_ended") throw new Error(`no screen: ${screen}`);
  return screen;
}

/** The mocks' state belongs to each test file, which hands it in. */
export function suiteHooks({ email, history }: { email: { refuse: Set<string>; starts: { to: string; at: number }[] }; history: { failNext: boolean } }) {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    email.refuse.clear();
    email.starts.length = 0;
    history.failNext = false;
  });

  afterEach(() => {
    email.refuse.clear();
    vi.restoreAllMocks();
  });
}
