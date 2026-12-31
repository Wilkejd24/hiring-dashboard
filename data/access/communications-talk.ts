import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { user } from "@/data/core/schema";
import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { REQUEST_NOTE_MAX } from "@/data/communications/model";
import { askerName, lockRequestTx, type RequestRow } from "@/data/communications/request-queries";
import { communicationRequest, communicationRequestNote } from "@/data/communications/schema";
import { MANAGE, VIEW } from "./communications-rules";
import { after, change, lockWaitingTx, REQUEST_CHANGED, REQUEST_GONE, stampOf } from "./communications-requests";
import { invalid, Refusal } from "./communications";
import type { Actor, UserActor } from "./index";
import { isId } from "@/data/core/ids";

/**
 * Stories 22.6 and 22.15: what is said on a request. Whoever handles requests asks and settles; the asker writes back.
 * Events hold ids and counts only, never the words. Nothing is emailed.
 */

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const gone = () => new Refusal("not_found", REQUEST_GONE);

async function addNoteTx(tx: Tx, by: UserActor, requestId: string, body: string) {
  await tx.insert(communicationRequestNote).values({ id: uuidv7(), requestId, byId: by.userId, body });
}

const cleanNote = (value: unknown, needed: string) => {
  const body = text(value);
  if ((!body && needed) || body.length > REQUEST_NOTE_MAX) throw invalid({ note: body ? `Keep this under ${REQUEST_NOTE_MAX} characters.` : needed });
  return body;
};

const set = (tx: Tx, row: RequestRow, values: Partial<RequestRow>) =>
  tx.update(communicationRequest).set({ ...values, updatedAt: after(row) }).where(eq(communicationRequest.id, row.id));

/** Asks the asker something before answering. It waits on them until they write back or change their request. */
export async function askTheAsker(actor: Actor | null, id: string, stamp: string, question: string) {
  return change(actor, MANAGE, "communication_request.asked", async (tx, a) => {
    const row = await lockWaitingTx(tx, id, stamp);
    await addNoteTx(tx, a, id, cleanNote(question, "Write your question."));
    await set(tx, row, { waitingOn: "asker", answerSeenAt: null });
    return id;
  });
}

/** Whether a question would reach them: still here, and able to open the request and answer. */
export async function canWriteBack(tx: Tx, userId: string): Promise<boolean> {
  const [asker] = await tx.select().from(user).where(eq(user.id, userId));
  return Boolean(asker?.active) && can(asker, VIEW);
}

/**
 * Story 22.15: a question after the yes. The answer stays yes; it waits on the asker until they write back, and theirs
 * then waits on whoever handles requests, as a change does.
 */
export async function askAfterYes(actor: Actor | null, id: string, question: string) {
  return change(actor, MANAGE, "communication_request.asked", async (tx, a) => {
    const row = isId(id) ? await lockRequestTx(tx, id) : null;
    if (!row) throw gone();
    if (row.state !== "accepted" || row.requestedBy === a.userId || !(await canWriteBack(tx, row.requestedBy))) throw new Refusal("conflict", REQUEST_CHANGED);
    if (row.waitingOn === "us") throw new Refusal("conflict", `${await askerName(tx, row.requestedBy)} wrote something first. Read it on the request.`);
    await addNoteTx(tx, a, id, cleanNote(question, "Write your question."));
    await set(tx, row, { waitingOn: "asker", answerSeenAt: null });
    return id;
  });
}

/** The asker writes: an answer to our question, or, after a yes, that something changed. */
export async function writeBack(actor: Actor | null, id: string, stamp: string, body: string) {
  return change(actor, VIEW, "communication_request.written_back", async (tx, a) => {
    const row = isId(id) ? await lockRequestTx(tx, id) : null;
    if (!row || row.requestedBy !== a.userId) throw gone();
    if (stampOf(row) !== stamp) throw new Refusal("conflict", REQUEST_CHANGED);
    if (row.state === "declined") throw new Refusal("conflict", "This one was answered. Send a new request instead.");
    await addNoteTx(tx, a, id, cleanNote(body, "Write what we should know."));
    await set(tx, row, { waitingOn: row.state === "new" ? null : "us" });
    return id;
  });
}

/** What changed after a yes has been dealt with, with a line to the asker if there is something to say. */
export async function settleChange(actor: Actor | null, id: string, stamp: string, body: string) {
  return change(actor, MANAGE, "communication_request.change_settled", async (tx, a) => {
    const row = isId(id) ? await lockRequestTx(tx, id) : null;
    if (!row) throw gone();
    if (stampOf(row) !== stamp || row.waitingOn !== "us") throw new Refusal("conflict", REQUEST_CHANGED);
    const line = cleanNote(body, "");
    if (line) await addNoteTx(tx, a, id, line);
    await set(tx, row, { waitingOn: null, ...(line && row.requestedBy !== a.userId ? { answerSeenAt: null } : {}) });
    return id;
  });
}
