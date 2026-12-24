import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { fail, ok, type ActionResult } from "@/src/core/result";
import type { Permission } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import { addDays, isDay } from "@/src/communications/days";
import { AUDIENCE_MAX, REASON_MAX, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput, type RequestStatus } from "@/src/communications/model";
import { askerName, listNewRequests, listRequestsOf, listUnseenOf, lockRequestTx, statusOf, type RequestRow } from "@/src/communications/request-queries";
import { communicationRequest } from "@/src/communications/schema";
import { assertOpenTx, Refusal } from "./communications";
import { isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/**
 * Staff requests through the data access layer (story 22.3). Asking and reading one's own need `communications.view`;
 * answering and reading everyone's need `communications.manage`. All need the module open to the person. Someone else's
 * request answers like one that isn't there. Events hold ids and counts only. Nothing is emailed.
 */

const VIEW: Permission = "communications.view";
const MANAGE: Permission = "communications.manage";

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
  status: RequestStatus;
  reason: string;
  itemId: string | null;
  /** Answered, and not seen until now. */
  unseen: boolean;
};

const mine = (r: RequestRow): MyRequest => ({
  id: r.id,
  stamp: stampOf(r),
  what: r.what,
  audience: r.audience,
  date: r.onDate,
  note: r.details,
  status: statusOf(r),
  reason: r.reply,
  itemId: r.itemId,
  unseen: r.state !== "new" && r.answerSeenAt === null,
});

async function read<T>(actor: Actor | null, permission: Permission, action: string, count: (result: T) => number, run: (tx: Tx, actor: UserActor) => Promise<T>) {
  return withAccess<{ value: T }>(
    actor,
    { permission, action, record: { type: "communication_request" }, details: (r) => ({ count: count(r.value) }) },
    async (tx, a) => {
      await assertOpenTx(tx, a);
      return { value: await run(tx, a) };
    },
  ).then((r) => r.value);
}

export async function listMyRequests(actor: Actor | null): Promise<MyRequest[]> {
  return read<MyRequest[]>(actor, VIEW, "communication_request.own_listed", (r) => r.length, async (tx, a) => (await listRequestsOf(tx, a.userId)).map(mine));
}

/** For Home: the person's own answers they have not seen. */
export async function listUnseenAnswers(actor: Actor | null): Promise<MyRequest[]> {
  return read<MyRequest[]>(actor, VIEW, "communication_request.answers_listed", (r) => r.length, async (tx, a) => (await listUnseenOf(tx, a.userId)).map(mine));
}

/** What the Ask screen needs; `request` is the person's own unanswered one being changed. */
export async function getAskForm(actor: Actor | null, id: string | null = null, now: Date = new Date()) {
  return read<{ today: string; request: MyRequest | null }>(
    actor,
    VIEW,
    "communication_request.form_opened",
    (r) => (r.request ? 1 : 0),
    async (tx, a) => {
      const own = id === null ? [] : await listRequestsOf(tx, a.userId);
      const found = own.find((r) => r.id === id && r.state === "new");
      return { today: churchDate(now), request: found ? mine(found) : null };
    },
  );
}

export type WaitingRequest = { id: string; stamp: string; asker: string; what: string; audience: string; date: string | null; note: string };

export async function listWaitingRequests(actor: Actor | null, now: Date = new Date()): Promise<{ today: string; requests: WaitingRequest[] }> {
  return read<{ today: string; requests: WaitingRequest[] }>(
    actor,
    MANAGE,
    "communication_request.waiting_listed",
    (r) => r.requests.length,
    async (tx) => ({
      today: churchDate(now),
      requests: (await listNewRequests(tx)).map(({ request: r, asker }) => ({ id: r.id, stamp: stampOf(r), asker, what: r.what, audience: r.audience, date: r.onDate, note: r.details })),
    }),
  );
}

/** One change to a request. `run` throws Refusal to leave everything as it was. */
async function change(actor: Actor | null, permission: Permission, action: string, run: (tx: Tx, actor: UserActor) => Promise<string>): Promise<ActionResult<{ id: string }>> {
  try {
    return ok(
      await withAccess<{ id: string }>(actor, { permission, action, record: { type: "communication_request", id: (r) => r.id || null } }, async (tx, a) => {
        await assertOpenTx(tx, a);
        return { id: await run(tx, a) };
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
  const unsure = input?.when === "unsure";
  const day = unsure ? "" : text(input?.date);
  if (!unsure) {
    if (!isDay(day) || day > addDays(today, 3 * 365)) problems.date = "Choose a date, or “Not sure yet”.";
    else if (day < today && day !== keep) problems.date = "Choose today or a later day.";
  }
  const note = text(input?.note);
  if (note.length > REQUEST_NOTE_MAX) problems.note = `Keep the note under ${REQUEST_NOTE_MAX} characters.`;
  if (Object.keys(problems).length > 0) throw new Refusal("invalid_input", "Check the highlighted fields.", problems);
  return { what, audience, onDate: unsure ? null : day, details: note };
}

export async function sendRequest(actor: Actor | null, input: RequestInput, now: Date = new Date()) {
  return change(actor, VIEW, "communication_request.sent", async (tx, a) => {
    const id = uuidv7();
    const at = new Date();
    await tx.insert(communicationRequest).values({ id, requestedBy: a.userId, ...clean(input, churchDate(now), null), createdAt: at, updatedAt: at });
    return id;
  });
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
const after = (row: RequestRow) => new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));

export async function changeRequest(actor: Actor | null, id: string, stamp: string, input: RequestInput, now: Date = new Date()) {
  return change(actor, VIEW, "communication_request.changed", async (tx, a) => {
    const row = await lockOwnTx(tx, a, id, stamp);
    await tx
      .update(communicationRequest)
      .set({ ...clean(input, churchDate(now), row.onDate), updatedAt: after(row) })
      .where(eq(communicationRequest.id, id));
    return id;
  });
}

export async function takeBackRequest(actor: Actor | null, id: string, stamp: string) {
  return change(actor, VIEW, "communication_request.taken_back", async (tx, a) => {
    await lockOwnTx(tx, a, id, stamp);
    await tx.delete(communicationRequest).where(eq(communicationRequest.id, id));
    return id;
  });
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
export async function answerTx(tx: Tx, row: RequestRow, by: UserActor, answer: { state: "accepted"; itemId: string } | { state: "declined"; reply: string }) {
  const at = after(row);
  await tx
    .update(communicationRequest)
    .set({ ...answer, handledBy: by.userId, answerSeenAt: row.requestedBy === by.userId ? at : null, updatedAt: at })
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

/** What Add starts from when it is opened from a request; null when it is no longer waiting. */
export async function requestToAddTx(tx: Tx, id: string) {
  const row = isId(id) ? await lockRequestTx(tx, id) : null;
  if (!row || row.state !== "new") return null;
  return { id: row.id, stamp: stampOf(row), asker: await askerName(tx, row.requestedBy), what: row.what, audience: row.audience, date: row.onDate, note: row.details };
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
      if (!row || row.requestedBy !== a.userId || row.state === "new" || stampOf(row) !== s.stamp) continue;
      // The stamp stays: seeing is not a change to the request.
      await tx.update(communicationRequest).set({ answerSeenAt: new Date() }).where(eq(communicationRequest.id, row.id));
      last = row.id;
    }
    return last;
  });
}
