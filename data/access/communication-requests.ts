import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { can, type Permission } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { addDays, isDay } from "@/data/communications/days";
import { AUDIENCE_MAX, REASON_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput, type RequestStatus } from "@/data/communications/model";
import { addWorkdays } from "@/data/communications/design";
import { isActivePerson, listActivePeople, readChurchDeadlines } from "@/data/communications/plan";
import { readDeadlines, type Deadlines } from "@/data/communications/deadlines";
import { dropAttachmentsTx, onRequest } from "@/data/communications/attachments";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import { cleanAnswers, readAnswers, statusOf, type Answers, type JobKind } from "@/data/communications/request";
import { countRequestNews, listDraftsToCheck, listPartsOf, listRequestsOf, listUnseenOf, lockRequestTx, type RequestRow } from "@/data/communications/request-queries";
import { findEvent, linkEventTx } from "@/data/communications/planning-center";
import { communicationRequest } from "@/data/communications/schema";
import { saveAttachmentsTx } from "./attachment-save";
import { deleteAttachmentFiles } from "./attachment-uploads";
import { shownAttachmentsTx } from "./attachment-views";
import { assertOpen, Refusal } from "./communications";
import { isAccessRefused, withAccess, withCountAccess, type Actor, type UserActor } from "./index";
import { viewerOfTx } from "./request-viewer";

/**
 * Staff requests through the data access layer (story 22.3). Asking and reading one's own need `communications.view`;
 * answering and reading everyone's need `communications.manage`. A job one was given needs neither (story 19.22). Someone else's
 * request answers like one that isn't there. Events hold ids and counts only. Nothing is emailed.
 */

const VIEW: Permission = "communications.view";
const MANAGE: Permission = "communications.manage";
/** Reading or changing a job one was given. `run` itself checks whose it is, and what else the person may see. */
const OWN_JOB: Permission = "communications.own_job";

export const REQUEST_GONE = "This request isn't there any more.";
export const ALREADY_ANSWERED = "This has already been answered. Reload the page to see how.";
export const REQUEST_CHANGED = "This request changed since you opened it. Reload the page to see it.";

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The version of a request as a person saw it. */
export const stampOf = (row: Pick<RequestRow, "updatedAt">) => row.updatedAt.toISOString();

export type MyRequest = {
  id: string;
  stamp: string;
  what: string;
  audience: string;
  date: string | null;
  note: string;
  answers: Answers;
  status: RequestStatus;
  reason: string;
  itemId: string | null;
  /** Answered, and not seen until now. */
  unseen: boolean;
};

/** Something from us to read: an answer or a question. */
export const hasNews = (r: Pick<RequestRow, "state" | "waitingOn">) => r.state !== "new" || r.waitingOn === "asker";

const mine = (r: RequestRow): MyRequest => ({
  id: r.id,
  stamp: stampOf(r),
  what: r.what,
  audience: r.audience,
  date: r.onDate,
  note: r.details,
  answers: readAnswers(r.answers, r.onDate),
  status: statusOf(r),
  reason: r.reply,
  itemId: r.itemId,
  unseen: hasNews(r) && r.answerSeenAt === null,
});

const assertOpenFor = (permission: Permission, a: UserActor) => (permission === OWN_JOB ? assertOpen(a) : undefined);

export async function read<T>(actor: Actor | null, permission: Permission, action: string, count: (result: T) => number, run: (tx: Tx, actor: UserActor) => Promise<T>) {
  return withAccess<{ value: T }>(
    actor,
    { permission, action, record: { type: "communication_request" }, details: (r) => ({ count: count(r.value) }) },
    async (tx, a) => {
      if (permission !== OWN_JOB) assertOpen(a);
      const value = await run(tx, a);
      // Not a job of theirs, so without the module it is refused like the rest of it, there or not.
      if (value === null) assertOpenFor(permission, a);
      return { value };
    },
  ).then((r) => r.value);
}

/** One's own request in the list: what is being made, when it starts going out, and whether a draft waits for a look. */
export type MyRequestRow = MyRequest & { jobs: { id: string; kind: JobKind; dueOn: string | null; doneOn: string | null }[]; firstOut: string | null; draft: boolean };

export async function listMyRequests(actor: Actor | null): Promise<MyRequestRow[]> {
  return read<MyRequestRow[]>(actor, VIEW, "communication_request.own_listed", (r) => r.length, async (tx, a) => {
    const rows = await listRequestsOf(tx, a.userId);
    const parts = await listPartsOf(tx, rows);
    const drafts = can(a, MANAGE) ? [] : (await listDraftsToCheck(tx, a.userId)).map((d) => d.id);
    return rows.map((r) => {
      const { jobs, firstOut } = parts.get(r.id)!;
      return { ...mine(r), jobs: jobs.map(({ id, kind, dueOn, doneOn }) => ({ id, kind, dueOn, doneOn })), firstOut, draft: drafts.includes(r.id) };
    });
  });
}

/** For Home: the person's own answers they have not seen. */
export async function listUnseenAnswers(actor: Actor | null): Promise<MyRequest[]> {
  return read<MyRequest[]>(actor, VIEW, "communication_request.answers_listed", (r) => r.length, async (tx, a) => (await listUnseenOf(tx, a.userId)).map(mine));
}

/** The menu's number on Requests: waiting for an answer (for whoever answers), one's own unseen answers and drafts to check, each request once. Late work is not in them: it always means someone is waiting for an answer, or has one. */
export async function countRequestsForMenu(actor: Actor | null): Promise<number> {
  return withCountAccess(actor, { permission: VIEW, action: "communication_request.menu_counted", record: { type: "communication_request" } }, async (tx, a) => {
    assertOpen(a);
    return countRequestNews(tx, a.userId, can(a, MANAGE));
  });
}

export type AskEvent = { id: string; name: string; date: string; time: string; place: string };

/** What the Ask screen needs, with the Planning Center event it starts from; `request` is the person's own unanswered one being changed. */
export async function getAskForm(actor: Actor | null, id: string | null = null, now: Date = new Date(), eventId: string | null = null) {
  return read<{ today: string; request: MyRequest | null; attachments: ShownAttachment[]; event: AskEvent | null; deadlines: Deadlines; me: string; people: { id: string; name: string }[] }>(
    actor,
    VIEW,
    "communication_request.form_opened",
    (r) => (r.request ? 1 : 0),
    async (tx, a) => {
      const own = id === null ? [] : await listRequestsOf(tx, a.userId);
      const found = own.find((r) => r.id === id && r.state === "new");
      const today = churchDate(now);
      const e = eventId === null ? null : await findEvent(tx, eventId);
      // What is not published there is for whoever handles requests alone.
      const event = e && e.onDate >= today && (e.listed || can(a, MANAGE)) ? { id: e.id, name: e.name, date: e.onDate, time: e.time, place: e.place } : null;
      // One being changed keeps the deadlines it was sent under.
      const deadlines = found ? readDeadlines(found.deadlines) : await readChurchDeadlines(tx);
      // Whoever handles requests may write one down for someone else.
      const viewer = found ? await viewerOfTx(tx, a, found) : null;
      const attachments = found && viewer ? await shownAttachmentsTx(tx, a, viewer, found) : [];
      return { today, event, deadlines, attachments, request: found ? mine(found) : null, me: a.userId, people: can(a, MANAGE) ? await listActivePeople(tx) : [] };
    },
  );
}

/** The church's promise when it was sent: an answer within so many working days. */
export const answerBy = (r: Pick<RequestRow, "createdAt" | "deadlines">) => addWorkdays(churchDate(r.createdAt), readDeadlines(r.deadlines).answerDays);

/** One change to a request. `run` throws Refusal to leave everything as it was. */
export async function change(actor: Actor | null, permission: Permission, action: string, run: (tx: Tx, actor: UserActor) => Promise<string>): Promise<ActionResult<{ id: string }>> {
  try {
    return ok(
      await withAccess<{ id: string }>(actor, { permission, action, record: { type: "communication_request", id: (r) => r.id || null } }, async (tx, a) => {
        if (permission !== OWN_JOB) assertOpen(a);
        try {
          return { id: await run(tx, a) };
        } catch (error) {
          if (error instanceof Refusal && error.code === "not_found") assertOpenFor(permission, a);
          throw error;
        }
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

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

/** A later moment than the one before, so a stamp seen earlier never matches again. */
export const after = (row: RequestRow) => new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));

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

/** For whoever answers: the request still unanswered, locked, as they saw it. */
export async function lockWaitingTx(tx: Tx, id: string, stamp: string) {
  const row = isId(id) ? await lockRequestTx(tx, id) : null;
  if (!row) throw new Refusal("not_found", "The person took this request back.");
  if (row.state !== "new") throw new Refusal("conflict", ALREADY_ANSWERED);
  if (stampOf(row) !== stamp) throw new Refusal("conflict", REQUEST_CHANGED);
  return row;
}

/** Marks a locked request answered. Someone answering their own has seen the answer. */
export async function answerTx(tx: Tx, row: RequestRow, by: UserActor, answer: { state: "accepted"; itemId: string | null; reply: string } | { state: "declined"; reply: string }) {
  const at = after(row);
  await tx
    .update(communicationRequest)
    .set({ ...answer, waitingOn: null, handledBy: by.userId, answerSeenAt: row.requestedBy === by.userId ? at : null, updatedAt: at })
    .where(eq(communicationRequest.id, row.id));
}

/** “Not this time”, with a reason the asker reads. */
export async function declineRequest(actor: Actor | null, id: string, stamp: string, reason: string) {
  return change(actor, MANAGE, "communication_request.declined", async (tx, a) => {
    const row = await lockWaitingTx(tx, id, stamp);
    const reply = text(reason);
    if (!reply || reply.length > REASON_MAX) throw new Refusal("invalid_input", "Check the highlighted fields.", { reason: `Give a reason, in up to ${REASON_MAX} characters.` });
    await answerTx(tx, row, a, { state: "declined", reply });
    return id;
  });
}

/**
 * The person has seen these answers, as shown to them. Only their own, and only an answer that has not changed since:
 * anything else is passed over.
 */
export async function markAnswersSeen(actor: Actor | null, shown: { id: string; stamp: string }[]) {
  return change(actor, VIEW, "communication_request.answer_seen", async (tx, a) => {
    const list = Array.isArray(shown) ? shown.slice(0, 200) : [];
    let last = "";
    for (const s of list) {
      const row = isId(s?.id) ? await lockRequestTx(tx, s.id) : null;
      if (!row || row.requestedBy !== a.userId || !hasNews(row) || stampOf(row) !== s.stamp) continue;
      // The stamp stays: seeing is not a change to the request.
      await tx.update(communicationRequest).set({ answerSeenAt: new Date() }).where(eq(communicationRequest.id, row.id));
      last = row.id;
    }
    return last;
  });
}
