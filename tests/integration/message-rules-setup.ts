// Shared setup for the message rule tests.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach } from "vitest";

export const { archiveCandidate, getApplication } = await import("@/data/access/candidates");

export const {
  correctContact,
  listContacts,
  listDecisionRecipients,
  listMessages,
  logContact,
  resendMessage,
  retryMessage,
  sendDecisionBatch,
  sendMessage,
} = await import("@/data/access/messages");

export const { declineApplication, recordHire, reopenApplication } = await import("@/data/access/moves");

export const { getRole, listRoles } = await import("@/data/access/roles");

export const { NOT_LOGGER_MESSAGE, REASON_REQUIRED, REASON_TOO_LONG, FUTURE_CONTACT_DATE, OLD_CONTACT_DATE } = await import("@/data/comms/contacts");

export const { ALREADY_TOLD_RETRY_MESSAGE, DECISION_CHANGED_RETRY_MESSAGE, NO_DECISION_RETRY_MESSAGE } = await import("@/data/comms/messages/refusals");

export const { defaultDecisionTemplate } = await import("@/data/comms/model");

export const { person } = await import("@/data/core/schema");

export const { loggedContact, message } = await import("@/data/comms/schema");

export const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");

export const { application, applicationHistory, role } = await import("@/data/hiring/schema");

export const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, resetDatabase } = await import("./helpers");

export const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;

export const WELCOME_ABOARD = STARTER_TEMPLATES.find((t) => t.name === "Welcome aboard")!;

export const DAY = 86_400_000;

export const fast = { intervalMs: 0 };

export type Actor = ReturnType<typeof actorFor>;

export async function setup() {
  const hm = actorFor(await addUser({ email: "quincy@example.org", name: "Quincy Holt", appRole: "hiring_manager" }));
  const hm2 = actorFor(await addUser({ email: "maria@example.org", name: "Maria Other", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm, "Youth Pastor");
  return { hm, hm2, admin, chad, roleId: r.id };
}

export const candidate = (hm: Actor, roleId: string, name: string) =>
  addCandidateOk(hm, roleId, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org` });

export async function addMessage(applicationId: string, kind: "update" | "decision" | "applicant_link" | "step_sent", status: "sent" | "failed" | "sending", at: Date) {
  const id = uuidv7();
  // To the candidate's own address: a message to another one is never sent again.
  const [to] = await ownerDb().select({ email: person.email }).from(application).innerJoin(person, eq(person.id, application.personId)).where(eq(application.id, applicationId));
  await ownerDb()
    .insert(message)
    .values({
      id,
      applicationId,
      kind,
      toEmail: to.email!,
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

export const sendDecision = (hm: Actor, applicationId: string) =>
  sendMessage(hm, applicationId, { messageId: uuidv7(), templateId: null, kind: "decision", subject: "Your application", body: "Thank you for applying." });

export async function fill(roleId: string) {
  await ownerDb().update(role).set({ status: "filled", attachmentCount: 0 }).where(eq(role.id, roleId));
}

export async function screenOf(actor: Actor, roleId: string) {
  const screen = await listDecisionRecipients(actor, roleId);
  if (!screen || screen === "not_ended") throw new Error(`no screen: ${screen}`);
  return screen;
}

export const readout = async (actor: Actor, roleId: string, now?: Date) => (await getRole(actor, roleId, now))!.decisionReadout;

/** The mocks' state belongs to each test file, which hands it in. */
export function setUpFile({ email }: { email: { refuse: Set<string> } }) {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    email.refuse.clear();
  });

  afterEach(() => {
    email.refuse.clear();
  });
}
