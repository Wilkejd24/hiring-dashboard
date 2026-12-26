import { eq } from "drizzle-orm";
import { readDeadlines, type Deadlines } from "@/data/communications/deadlines";
import type { ShownAttachment } from "@/data/communications/attachment-model";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { can, type Permission } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { chosenPlaces } from "@/data/communications/dates";
import { addDays, isDay } from "@/data/communications/days";
import { REASON_MAX, REQUEST_NOTE_MAX, TIME_MAX, type Level, type PlaceRule, type RequestStatus } from "@/data/communications/model";
import { isActivePerson, listActivePeople, listItemPlaces, listPlaces, listPlanRows } from "@/data/communications/plan";
import { JOB_KINDS, JOB_NAMES, readAnswers, statusOf, type Answers, type JobKind } from "@/data/communications/request";
import { askerName, findJob, listDoneSince, listNotes, listOpenJobs, lockRequestTx, readRequest, type JobRow, type RequestRow } from "@/data/communications/request-queries";
import { communicationJob, communicationRequest, communicationRequestNote } from "@/data/communications/schema";
import type { DesignStep } from "@/data/communications/design";
import { listDesignJobs, stepOf } from "@/data/communications/work";
import { after, answerBy, answerTx, change, hasNews, lockWaitingTx, read, REQUEST_CHANGED, REQUEST_GONE, stampOf } from "./communication-requests";
import { readDesignTx, type DesignView } from "./communications-design";
import { cleanItem, handles, invalid, putOnPlanTx, Refusal } from "./communications";
import { withAccess, type Actor, type UserActor } from "./index";
import { shownAttachmentsTx } from "./attachment-views";
import { viewerOfTx } from "./request-viewer";

/**
 * Story 22.6: one request, its answer, and what is being made for it. The asker, whoever handles requests and whoever
 * has a job on it (with the module or without, story 19.22) may read it; to anyone else it isn't there. Answering needs `communications.manage`. A job is marked
 * done by its owner or by whoever handles requests. Events hold ids and counts only. Nothing is emailed.
 */

const VIEW: Permission = "communications.view";
const MANAGE: Permission = "communications.manage";
const OWN_JOB: Permission = "communications.own_job";
const LINK_MAX = 500;

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const gone = () => new Refusal("not_found", REQUEST_GONE);

/** A job as lists show it: a design one says which step it is at. */
export type ShownJob = JobRow & { step: DesignStep | null };

async function withSteps<T extends JobRow>(tx: Tx, jobs: T[], today: string): Promise<(T & { step: DesignStep | null })[]> {
  const steps = new Map((await listDesignJobs(tx, { requestIds: jobs.filter((j) => j.kind === "design").map((j) => j.requestId) }, today)).map((d) => [d.jobId, stepOf(d)]));
  return jobs.map((j) => ({ ...j, step: steps.get(j.id) ?? null }));
}

export type RequestView = {
  today: string;
  id: string;
  stamp: string;
  what: string;
  audience: string;
  date: string | null;
  note: string;
  answers: Answers;
  asker: string;
  mine: boolean;
  canManage: boolean;
  me: string;
  status: RequestStatus;
  /** Something changed after a yes, and nobody has dealt with it. */
  changed: boolean;
  answerBy: string;
  /** The ones it was sent under. */
  deadlines: Deadlines;
  answeredBy: string;
  reply: string;
  unseen: boolean;
  notes: { id: string; by: string; mine: boolean; body: string; day: string }[];
  jobs: ShownJob[];
  /** Story 22.7: the design job up close. */
  design: DesignView | null;
  /** The module is open to them; without it they are here for a job given to them. */
  open: boolean;
  /** Story 22.13. */
  attachments: ShownAttachment[];
  /** The asker and whoever handles requests may add, until it is “not this time”. */
  canAttach: boolean;
  itemId: string | null;
  places: { id: string; name: string; days: string[] }[];
  /** What answering needs; null once answered, and for anyone who may not. */
  answering: { places: PlaceRule[]; people: { id: string; name: string }[]; taken: Record<string, Record<string, number>> } | null;
};

/** One request, or null when there is none the person may read. */
export async function getRequest(actor: Actor | null, id: string, now: Date = new Date()): Promise<RequestView | null> {
  return read<RequestView | null>(actor, OWN_JOB, "communication_request.viewed", (r) => (r ? 1 : 0), async (tx, a) => {
    const row = isId(id) ? await readRequest(tx, id) : null;
    if (!row) return null;
    const viewer = await viewerOfTx(tx, a, row);
    if (!viewer) return null;
    // Without the module there is only their own job (story 19.22).
    const { open, mine, canManage, jobs } = viewer;
    const today = churchDate(now);
    const rules = await listPlaces(tx);
    const itemPlaces = row.itemId ? await listItemPlaces(tx, row.itemId) : [];
    const answering = canManage && row.state === "new";
    const taken: Record<string, Record<string, number>> = {};
    if (answering) for (const r of await listPlanRows(tx, today, null)) (taken[r.placeId] ??= {})[r.day] = (taken[r.placeId][r.day] ?? 0) + 1;
    return {
      today,
      id: row.id,
      stamp: stampOf(row),
      what: row.what,
      audience: row.audience,
      date: row.onDate,
      note: row.details,
      answers: readAnswers(row.answers, row.onDate),
      asker: await askerName(tx, row.requestedBy),
      mine,
      canManage,
      me: a.userId,
      status: statusOf(row),
      changed: row.waitingOn === "us",
      answerBy: answerBy(row),
      deadlines: readDeadlines(row.deadlines),
      answeredBy: open && row.handledBy ? await askerName(tx, row.handledBy) : "",
      reply: open ? row.reply : "",
      unseen: mine && hasNews(row) && row.answerSeenAt === null,
      // What was said is between the asker and whoever answers.
      notes: mine || canManage ? (await listNotes(tx, id)).map((n) => ({ id: n.id, by: n.by, mine: n.byId === a.userId, body: n.body, day: churchDate(n.at) })) : [],
      jobs: await withSteps(tx, jobs, today),
      design: await readDesignTx(tx, a, row, jobs.find((j) => j.kind === "design")?.ownerId, today),
      open,
      attachments: await shownAttachmentsTx(tx, a, viewer, row),
      canAttach: (mine || canManage) && row.state !== "declined",
      itemId: open ? row.itemId : null,
      places: (open ? itemPlaces : []).map((p) => ({ id: p.id, name: rules.find((r) => r.id === p.placeId)?.name ?? "", days: p.days.map((d) => d.day) })),
      answering: answering ? { places: rules.filter((p) => p.inUse && p.weekday !== null), people: await listActivePeople(tx), taken } : null,
    };
  });
}

export type YesInput = {
  /** For telling people: how big it is and where it goes. */
  level: number;
  placeIds: string[];
  /** When the request has no date: the event's, or the first day and a number of weeks. */
  when: "event" | "ongoing";
  date: string;
  weeks: string;
  jobs: { kind: JobKind; ownerId: string; dueOn: string }[];
  line: string;
};

async function cleanJobs(tx: Tx, needs: readonly string[], given: YesInput["jobs"], today: string) {
  const problems: Record<string, string> = {};
  const jobs: { kind: JobKind; ownerId: string; dueOn: string | null }[] = [];
  for (const kind of JOB_KINDS.filter((k) => needs.includes(k))) {
    const job = Array.isArray(given) ? given.find((j) => j?.kind === kind) : undefined;
    const ownerId = text(job?.ownerId), dueOn = text(job?.dueOn);
    if (!isId(ownerId) || !(await isActivePerson(tx, ownerId))) problems[`${kind}-owner`] = `Choose who has it.`;
    if (dueOn && (!isDay(dueOn) || dueOn < today || dueOn > addDays(today, 3 * 365))) problems[`${kind}-due`] = "Choose today or a later day.";
    jobs.push({ kind, ownerId, dueOn: dueOn || null });
  }
  return { jobs, problems };
}

/** Yes: puts it on the plan when people are to be told, gives each thing to make to a person, and answers the asker. */
export async function sayYes(actor: Actor | null, id: string, stamp: string, input: YesInput, now: Date = new Date()) {
  return change(actor, MANAGE, "communication_request.accepted", async (tx, a) => {
    const row = await lockWaitingTx(tx, id, stamp);
    const today = churchDate(now);
    const answers = readAnswers(row.answers, row.onDate);
    const { jobs, problems } = await cleanJobs(tx, answers.needs, input?.jobs, today);
    const line = text(input?.line);
    if (line.length > REASON_MAX) problems.line = `Keep this under ${REASON_MAX} characters.`;
    let itemId: string | null = null;
    if (answers.needs.includes("tell")) {
      const places = await listPlaces(tx);
      const ids = Array.isArray(input?.placeIds) ? places.filter((p) => p.inUse && input.placeIds.includes(p.id)).map((p) => p.id) : [];
      if (ids.length === 0) problems.places = "Choose at least one place.";
      const ongoing = row.onDate === null && input?.when === "ongoing";
      const day = row.onDate ?? text(input?.date);
      const clean = await cleanItem(
        tx,
        // A request asks for the time in more words than the plan has room for.
        { title: row.what, level: input?.level, when: ongoing ? "ongoing" : "event", eventDate: day, eventTime: answers.time.slice(0, TIME_MAX), startDate: day, weeks: text(input?.weeks), ownerId: a.userId, audience: row.audience, notes: "" },
        today,
        null,
      ).catch((error: unknown) => {
        if (error instanceof Refusal && error.fields) return void Object.assign(problems, error.fields);
        throw error;
      });
      if (Object.keys(problems).length > 0 || !clean) throw invalid(problems);
      itemId = await putOnPlanTx(tx, a, clean, today, chosenPlaces(places, clean.level as Level, ids));
    }
    if (Object.keys(problems).length > 0) throw invalid(problems);
    for (const job of jobs) await tx.insert(communicationJob).values({ id: uuidv7(), requestId: id, ...job });
    await answerTx(tx, row, a, { state: "accepted", itemId, reply: line });
    return id;
  });
}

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

/** Marks a job done, or not done after all. The asker is told when there is a link to use. */
export async function setJobDone(actor: Actor | null, jobId: string, input: { done: boolean; link: string }, now: Date = new Date()) {
  return change(actor, OWN_JOB, "communication_request.job_changed", async (tx, a) => {
    const found = isId(jobId) ? await findJob(tx, jobId) : null;
    const row = found ? await lockRequestTx(tx, found.requestId) : null;
    if (!found || !row || (found.ownerId !== a.userId && !handles(a))) throw new Refusal("not_found", "This isn't there any more.");
    const link = input?.done ? text(input.link) : "";
    if (link && (link.length > LINK_MAX || !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(link))) throw invalid({ link: "Paste the whole link, starting with https://" });
    if (input?.done && !link && found.kind === "signup") throw invalid({ link: "Paste the link people sign up with." });
    await tx.update(communicationJob).set({ doneOn: input?.done ? churchDate(now) : null, link, updatedAt: new Date() }).where(eq(communicationJob.id, jobId));
    if (link && row.requestedBy !== a.userId) await tx.update(communicationRequest).set({ answerSeenAt: null }).where(eq(communicationRequest.id, row.id));
    return row.id;
  });
}

export type OpenJob = ShownJob & { what: string; itemId: string | null; name: string };
export type OpenJobs = { today: string; me: string; jobs: OpenJob[] };

async function openJobs(tx: Tx, a: UserActor, ownerId: string | null, now: Date): Promise<OpenJobs> {
  const today = churchDate(now);
  return { today, me: a.userId, jobs: (await withSteps(tx, await listOpenJobs(tx, ownerId), today)).map((j) => ({ ...j, name: JOB_NAMES[j.kind] })) };
}

/** What the signed-in person has to make. */
export async function listMyJobs(actor: Actor | null, now: Date = new Date()): Promise<OpenJobs> {
  const found = await withAccess<OpenJobs | null>(
    actor,
    { permission: OWN_JOB, action: "communication_request.own_jobs_listed", record: { type: "communication_request" }, details: (r) => ({ count: r.jobs.length }) },
    async (tx, a) => {
      const jobs = await openJobs(tx, a, a.userId, now);
      // Home asks for everyone. Without the module, nothing to make is nothing read.
      return jobs.jobs.length || can(a, VIEW) ? jobs : null;
    },
  );
  return found ?? { today: churchDate(now), me: actor?.kind === "user" ? actor.userId : "", jobs: [] };
}

/** Everyone's, for whoever handles requests. */
export async function listAllJobs(actor: Actor | null, now: Date = new Date()): Promise<OpenJobs> {
  return read<OpenJobs>(actor, MANAGE, "communication_request.jobs_listed", (r) => r.jobs.length, (tx, a) => openJobs(tx, a, null, now));
}

export type DoneJob = { id: string; requestId: string; what: string; name: string; owner: string; doneOn: string };

/** What was finished this month, for whoever handles requests. */
export async function listDoneThisMonth(actor: Actor | null, now: Date = new Date()): Promise<DoneJob[]> {
  return read<DoneJob[]>(actor, MANAGE, "communication_request.done_listed", (r) => r.length, async (tx) =>
    (await listDoneSince(tx, `${churchDate(now).slice(0, 7)}-01`)).map((j) => ({ id: j.id, requestId: j.requestId, what: j.what, name: JOB_NAMES[j.kind], owner: j.owner, doneOn: j.doneOn! })),
  );
}
