// Shared setup for the held message tests.

import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, beforeEach } from "vitest";

export const { COMMS_ACTOR } = await import("@/data/access");

export const { archiveCandidate } = await import("@/data/access/candidates");

export const {
  cancelDecisionBatch,
  cancelMessage,
  listContacts,
  listMessages,
  queueSystemMessageTx,
  runMessageRelease,
  sendDecisionBatch,
  sendMessage,
  sendMessageNow,
  retryMessage,
} = await import("@/data/access/messages");

export const { declineApplication, reopenApplication } = await import("@/data/access/moves");

export const { changeRoleStatus, getRole } = await import("@/data/access/roles");

export const { messageHoldMs } = await import("@/data/comms/messages/input");

export const { message } = await import("@/data/comms/schema");

export const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");

export const { application, applicationHistory } = await import("@/data/hiring/schema");

export const { churchDate } = await import("@/data/comms/model");

export const { getDb } = await import("@/data/platform/db");

export const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

export const UPDATE_TEMPLATE = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;

export const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;

export const ENUMS = new Set(["update", "decision", "declined", "scheduled", "sending", "sent", "failed", "cancelled", "refused", "sender", "archived", "no_decision", "decision_changed", "message.send", "system", "comms", "hired"]);

export const HOLD = 5 * 60_000;

/** Past the end of any hold made now. */
export const later = () => new Date(Date.now() + HOLD + 60_000);

export type Actor = ReturnType<typeof actorFor>;

export async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, admin, chad, role, sam };
}

export const input = (kind: "update" | "decision" = "update") => ({
  messageId: uuidv7(),
  templateId: kind === "update" ? UPDATE_TEMPLATE.id : null,
  kind,
  subject: kind === "update" ? "Your application, Sam" : "About your application",
  body: "Hi Sam,\n\nThanks for applying.\n\nJustin",
});

export async function send(actor: Actor, applicationId: string, kind: "update" | "decision" = "update") {
  const result = await sendMessage(actor, applicationId, input(kind));
  if (!result.ok) throw new Error(`send failed: ${JSON.stringify(result.error)}`);
  return result.data;
}

export const rows = () => ownerDb().select().from(message);

export const row = async (id: string) => (await rows()).find((m) => m.id === id)!;

/** The mocks' state belongs to each test file, which hands it in. */
export function setUpFile({ email }: { email: { refuse: Set<string> } }) {
  beforeAll(() => {
    process.env.MESSAGE_HOLD_SECONDS = "300";
  });

  afterAll(() => {
    process.env.MESSAGE_HOLD_SECONDS = "0";
  });

  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    email.refuse.clear();
  });
}
