import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import { isId } from "@/data/core/ids";
import type { ActionResult } from "@/data/core/result";
import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { dropAttachmentsTx, onRequest } from "@/data/communications/attachments";
import { addDays, isDay } from "@/data/communications/days";
import { AUDIENCE_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput } from "@/data/communications/model";
import { isActivePerson, readChurchDeadlines } from "@/data/communications/plan";
import { linkEventTx } from "@/data/communications/planning-center";
import { cleanAnswers, type Answers } from "@/data/communications/request";
import { lockRequestTx } from "@/data/communications/request-queries";
import { communicationRequest } from "@/data/communications/schema";
import { saveAttachmentsTx } from "./attachment-save";
import { deleteAttachmentFiles } from "./attachment-uploads";
import { Refusal } from "./communications";
import { MANAGE, VIEW } from "./communications-rules";
import { after, ALREADY_ANSWERED, change, REQUEST_CHANGED, REQUEST_GONE, stampOf } from "./communications-requests";
import type { Actor, UserActor } from "./index";

/** A person asking for something, changing it and taking it back, only until it is answered (story 22.3). */

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** `keep`: the date a request being changed already has, which may be past by now. */
function clean(input: RequestInput, today: string, keep: string | null) {
  const problems: Record<string, string> = {};
  const what = text(input?.what);
  if (!what || what.length > WHAT_MAX) problems.what = `Say what it is, in up to ${WHAT_MAX} characters.`;
  const audience = text(input?.audience);
  if (!audience || audience.length > AUDIENCE_MAX) problems.audience = `Say who it is for, in up to ${AUDIENCE_MAX} characters.`;
  const when = input?.when === "unsure" || input?.when === "none" ? input.when : "date";
  const day = when === "date" ? text(input?.date) : "";
  if (when === "date") {
    if (!isDay(day) || day > addDays(today, 3 * 365)) problems.date = "Choose a date, or say there isn’t one.";
    else if (day < today && day !== keep) problems.date = "Choose today or a later day.";
  }
  const note = text(input?.note);
  if (note.length > REQUEST_NOTE_MAX) problems.note = `Keep the note under ${REQUEST_NOTE_MAX} characters.`;
  const told = cleanAnswers(input?.answers, when);
  Object.assign(problems, told.problems);
  if (Object.keys(problems).length > 0) throw new Refusal("invalid_input", "Check the highlighted fields.", problems);
  return { what, audience, onDate: when === "date" ? day : null, details: note, answers: told.answers };
}

/** Stored files a change let go of are deleted once it has been saved, and only then. */
async function thenDelete(run: (dropped: string[]) => Promise<ActionResult<{ id: string }>>) {
  const dropped: string[] = [];
  const result = await run(dropped);
  if (result.ok) await deleteAttachmentFiles(dropped);
  return result;
}

const asksForDesign = (answers: Answers) => ({ design: answers.needs.includes("design"), notes: true });

export async function sendRequest(actor: Actor | null, input: RequestInput, now: Date = new Date()) {
  return thenDelete((dropped) => change(actor, VIEW, "communication_request.sent", async (tx, a) => {
    const id = uuidv7();
    const at = new Date();
    const askedBy = text(input?.askedBy) || a.userId;
    if (askedBy !== a.userId && !(can(a, MANAGE) && isId(askedBy) && (await isActivePerson(tx, askedBy)))) throw new Refusal("invalid_input", "Check the highlighted fields.", { askedBy: "Choose who asked." });
    const values = clean(input, churchDate(now), null);
    await tx.insert(communicationRequest).values({ id, requestedBy: askedBy, ...values, deadlines: await readChurchDeadlines(tx), createdAt: at, updatedAt: at });
    dropped.push(...(await saveAttachmentsTx(tx, a, id, input.attachments, asksForDesign(values.answers))));
    if (typeof input?.eventId === "string" && input.eventId) await linkEventTx(tx, input.eventId, id);
    return id;
  }));
}

/** The person's own unanswered request, locked, as they saw it. */
async function lockOwnTx(tx: Tx, actor: UserActor, id: string, stamp: string) {
  const row = isId(id) ? await lockRequestTx(tx, id) : null;
  if (!row || row.requestedBy !== actor.userId) throw new Refusal("not_found", REQUEST_GONE);
  if (row.state !== "new") throw new Refusal("conflict", ALREADY_ANSWERED);
  if (stampOf(row) !== stamp) throw new Refusal("conflict", REQUEST_CHANGED);
  return row;
}

export async function changeRequest(actor: Actor | null, id: string, stamp: string, input: RequestInput, now: Date = new Date()) {
  return thenDelete((dropped) => change(actor, VIEW, "communication_request.changed", async (tx, a) => {
    const row = await lockOwnTx(tx, a, id, stamp);
    const values = clean(input, churchDate(now), row.onDate);
    await tx
      .update(communicationRequest)
      // Changing it answers whatever we asked.
      .set({ ...values, waitingOn: null, updatedAt: after(row) })
      .where(eq(communicationRequest.id, id));
    dropped.push(...(await saveAttachmentsTx(tx, a, id, input.attachments, asksForDesign(values.answers))));
    return id;
  }));
}

export async function takeBackRequest(actor: Actor | null, id: string, stamp: string) {
  return thenDelete((dropped) => change(actor, VIEW, "communication_request.taken_back", async (tx, a) => {
    await lockOwnTx(tx, a, id, stamp);
    // Their stored files are queued first: the rows would go with the request and take the keys with them.
    dropped.push(...(await dropAttachmentsTx(tx, onRequest(id))));
    await tx.delete(communicationRequest).where(eq(communicationRequest.id, id));
    return id;
  }));
}
