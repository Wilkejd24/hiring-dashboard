import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { user } from "@/data/core/schema";
import { can, type Permission } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { isDay } from "@/data/communications/days";
import { listAttachments } from "@/data/communications/attachments";
import {
  BRIEF_TEXT_MAX,
  FILE_TYPES,
  SIZES,
  touchedBy,
  type BriefValues,
  type DesignState,
  type DesignStep,
  type Facts,
} from "@/data/communications/design";
import { REQUEST_NOTE_MAX } from "@/data/communications/model";
import { readDesignUrl, readItem } from "@/data/communications/plan";
import { blankAnswers, JOB_KINDS, LINES_MAX, type JobKind } from "@/data/communications/request";
import { findJob, listDraftsToCheck, lockRequestTx, requestForItem, type RequestRow } from "@/data/communications/request-queries";
import { communicationDesignWork, communicationJob, communicationRequest } from "@/data/communications/schema";
import { listDesignJobs, stepOf, type DesignJobNow } from "@/data/communications/work";
import { change, read, REQUEST_GONE } from "./communication-requests";
import { changed, handles, invalid, ITEM_GONE, Refusal } from "./communications";
import type { Actor, UserActor } from "./index";

/**
 * Story 22.7: the design job of a request. Whoever has the job, or handles requests, writes the brief and says
 * when it was sent; it is done like any other job. Drafts are looked at, changed and approved with the design team, never
 * here. If they like, they ask the asker whether the facts on a draft are right. Nothing is sent anywhere. Events hold ids and counts only, never the brief's words.
 */

const VIEW: Permission = "communications.view";
const MANAGE: Permission = "communications.manage";
/** For what the person who has the job does, module or not (story 19.22). */
const OWN_JOB: Permission = "communications.own_job";
const LINK_MAX = 500;
const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const gone = () => new Refusal("not_found", REQUEST_GONE);

export type DesignView = {
  jobId: string;
  requestId: string;
  /** Goes back with every change; "" until someone has touched the design. */
  version: string;
  state: DesignState;
  sentOn: string | null;
  sendBy: string;
  firstDraftOn: string;
  finalOn: string;
  /** Too late for the usual dates; these are the earliest honest ones. */
  tooLate: boolean;
  late: boolean;
  /** The draft the asker is asked to check; "" when they are not asked. */
  draftLink: string;
  facts: Facts | null;
  factsNote: string;
  /** The asker can be asked about the facts: they can open the module, and do not handle requests themselves. */
  askerChecks: boolean;
  /** Story 22.13: stored files to add to their form, and how many attachments came after the brief went. */
  files: { count: number; addedSince: number };
  /** For whoever works on it; null for the asker. */
  work: { values: BriefValues; designUrl: string } | null;
};

// Adding or removing an attachment changes the brief without touching the design's own row.
const versionOf = (d: DesignJobNow) => {
  const saved = d.stored?.updatedAt.toISOString() ?? "";
  return d.attached === "[]" ? saved : `${saved} ${createHash("sha1").update(d.attached).digest("base64url")}`;
};

async function asksAbout(tx: Tx, askerId: string) {
  const [asker] = await tx.select().from(user).where(eq(user.id, askerId));
  if (!asker?.active) return false;
  return !can(asker, MANAGE) && can(asker, VIEW);
}

/** `sentAt`: null unless it is with the design team; "" for one sent before attachments, so all of them came after. */
async function filesOf(tx: Tx, requestId: string, sentAt: string | null) {
  const rows = await listAttachments(tx, [requestId]);
  return { count: rows.filter((r) => r.storageKey).length, addedSince: sentAt === null ? 0 : rows.filter((r) => !sentAt || r.createdAt > new Date(sentAt)).length };
}

/** The design of a request the caller has already been allowed to read, or null when it has none. */
export async function readDesignTx(tx: Tx, a: UserActor, row: RequestRow, ownerId: string | undefined, today: string): Promise<DesignView | null> {
  const [d] = await listDesignJobs(tx, { requestIds: [row.id] }, today);
  if (!d) return null;
  const { now, stored } = d;
  const asked = now.state === "with_design" ? stored : null;
  return {
    jobId: d.jobId,
    requestId: row.id,
    version: versionOf(d),
    state: now.state,
    sentOn: stored?.sentOn ?? null,
    sendBy: now.sendBy,
    firstDraftOn: now.firstDraftOn,
    finalOn: now.finalOn,
    tooLate: now.tooLate,
    late: now.late,
    draftLink: asked?.draftLink ?? "",
    facts: asked?.facts ?? null,
    factsNote: asked?.factsNote ?? "",
    askerChecks: await asksAbout(tx, row.requestedBy),
    files: await filesOf(tx, row.id, now.state === "with_design" ? (stored?.brief.sentAt ?? "") : null),
    work: handles(a) || ownerId === a.userId ? { values: now.values, designUrl: await readDesignUrl(tx) } : null,
  };
}

export type Brief = { requestId: string; what: string; design: DesignView; values: BriefValues; designUrl: string };

/** The brief to change, for whoever works on the design; to anyone else it isn't there. */
export async function getBrief(actor: Actor | null, requestId: string, now: Date = new Date()): Promise<Brief | null> {
  return read<Brief | null>(actor, OWN_JOB, "communication_request.brief_viewed", (r) => (r ? 1 : 0), async (tx, a) => {
    const [row] = isId(requestId) ? await tx.select().from(communicationRequest).where(eq(communicationRequest.id, requestId)) : [];
    if (!row) return null;
    const [job] = (await tx.select().from(communicationJob).where(eq(communicationJob.requestId, row.id))).filter((j) => j.kind === "design");
    const design = job ? await readDesignTx(tx, a, row, job.ownerId, churchDate(now)) : null;
    return design?.work ? { requestId: row.id, what: row.what, design, values: design.work.values, designUrl: design.work.designUrl } : null;
  });
}

/** Locks the request, then checks that nobody else moved the design since the page was opened. */
async function lockTx(tx: Tx, jobId: string, version: string, today: string) {
  const job = isId(jobId) ? await findJob(tx, jobId) : null;
  const row = job?.kind === "design" ? await lockRequestTx(tx, job.requestId) : null;
  if (!job || !row) throw gone();
  const [d] = await listDesignJobs(tx, { requestIds: [row.id] }, today);
  if (!d) throw gone();
  return { job, row, d, fresh: () => { if (versionOf(d) !== version) throw changed(); } };
}

async function lockForWorkTx(tx: Tx, a: UserActor, jobId: string, version: string, today: string) {
  const at = await lockTx(tx, jobId, version, today);
  if (at.job.ownerId !== a.userId && !handles(a)) throw gone();
  at.fresh();
  return at;
}

type Stored = Partial<typeof communicationDesignWork.$inferInsert>;

/** `updated_at` is the version, so it always moves on. */
async function writeTx(tx: Tx, d: DesignJobNow, set: Stored) {
  const updatedAt = new Date(Math.max(Date.now(), (d.stored?.updatedAt.getTime() ?? 0) + 1));
  await tx
    .insert(communicationDesignWork)
    .values({ jobId: d.jobId, ...set, updatedAt })
    .onConflictDoUpdate({ target: communicationDesignWork.jobId, set: { ...set, updatedAt } });
}

const yesNo = (value: unknown) => (value === true || value === false ? value : null);
const chosenFrom = <T extends string>(all: readonly T[], value: unknown) => all.filter((x) => Array.isArray(value) && value.includes(x));

/** A date typed by a person may not be in the past; one already there may stay. */
function cleanBrief(input: BriefValues, before: BriefValues, today: string): BriefValues {
  const values: BriefValues = {
    title: text(input?.title),
    finalized: yesNo(input?.finalized),
    content: text(input?.content),
    firstDraftOn: text(input?.firstDraftOn),
    finalOn: text(input?.finalOn),
    sizes: chosenFrom(SIZES, input?.sizes),
    bleeds: input?.bleeds === true,
    audience: text(input?.audience),
    inspiration: text(input?.inspiration),
    description: text(input?.description),
    fileTypes: chosenFrom(FILE_TYPES, input?.fileTypes),
    stockPhotos: yesNo(input?.stockPhotos),
  };
  const problems: Record<string, string> = {};
  for (const key of ["title", "content", "audience", "inspiration", "description"] as const) {
    if (values[key].length > BRIEF_TEXT_MAX) problems[key] = `Keep this under ${BRIEF_TEXT_MAX} characters.`;
  }
  for (const key of ["firstDraftOn", "finalOn"] as const) {
    if (!isDay(values[key])) problems[key] = "Choose a date.";
    else if (values[key] !== before[key] && values[key] < today) problems[key] = "Choose today or a later day.";
  }
  if (!problems.firstDraftOn && !problems.finalOn && values.finalOn < values.firstDraftOn) problems.finalOn = "The final date is before the first draft.";
  if (Object.keys(problems).length > 0) throw invalid(problems);
  return values;
}

/** Saves the brief as typed. */
export async function saveBrief(actor: Actor | null, jobId: string, input: { version: string; values: BriefValues }, now: Date = new Date()) {
  return change(actor, OWN_JOB, "communication_request.brief_saved", async (tx, a) => {
    const today = churchDate(now);
    const { row, d } = await lockForWorkTx(tx, a, jobId, input?.version, today);
    const values = cleanBrief(input.values, d.now.values, today);
    const sent = d.now.state !== "to_send";
    await writeTx(tx, d, {
      brief: { ...d.stored?.brief, values, touched: touchedBy(d.now.values, values, d.stored?.brief.touched ?? []) },
      ...(sent ? { firstDraftOn: values.firstDraftOn, finalOn: values.finalOn } : {}),
    });
    return row.id;
  });
}

/** Says the brief went to the design team, or that it did not after all. */
export async function markSent(actor: Actor | null, jobId: string, version: string, sent: boolean, now: Date = new Date()) {
  return change(actor, OWN_JOB, "communication_request.design_sent", async (tx, a) => {
    const today = churchDate(now);
    const { row, d } = await lockForWorkTx(tx, a, jobId, version, today);
    if (d.now.state !== (sent ? "to_send" : "with_design")) throw changed();
    const { values } = d.now;
    // What was on screen when it went is what was sent.
    if (sent) await writeTx(tx, d, { sentOn: today, firstDraftOn: values.firstDraftOn, finalOn: values.finalOn, brief: { ...d.stored?.brief, values, sentAt: new Date().toISOString() } });
    // A brief nobody typed in follows the request again, attachments added since included.
    else await writeTx(tx, d, { sentOn: null, firstDraftOn: null, finalOn: null, draftLink: "", facts: null, factsNote: "", ...(d.stored?.brief.touched?.length ? {} : { brief: { ...d.stored?.brief, values: undefined, sentAt: undefined } }) });
    return row.id;
  });
}

/** Asks the asker whether the facts on a draft are right. Asking again, about a newer draft, starts afresh. */
export async function askForFacts(actor: Actor | null, jobId: string, version: string, link: string, now: Date = new Date()) {
  return change(actor, OWN_JOB, "communication_request.facts_asked", async (tx, a) => {
    const { row, d } = await lockForWorkTx(tx, a, jobId, version, churchDate(now));
    if (d.now.state !== "with_design" || !(await asksAbout(tx, row.requestedBy))) throw changed();
    const draftLink = text(link);
    if (draftLink.length > LINK_MAX || !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(draftLink)) throw invalid({ link: "Paste the whole link, starting with https://" });
    await writeTx(tx, d, { draftLink, facts: null, factsNote: "" });
    return row.id;
  });
}

/** The asker says whether the facts on the draft are right. They may change their mind until it is done. */
export async function checkFacts(actor: Actor | null, jobId: string, version: string, input: { right: boolean; note: string }, now: Date = new Date()) {
  return change(actor, VIEW, "communication_request.facts_checked", async (tx, a) => {
    const { row, d, fresh } = await lockTx(tx, jobId, version, churchDate(now));
    if (row.requestedBy !== a.userId) throw gone();
    fresh();
    if (d.now.state !== "with_design" || !d.stored?.draftLink) throw changed();
    const right = input?.right === true;
    const note = right ? "" : text(input?.note);
    if (!right && !note) throw invalid({ note: "Say what is wrong." });
    if (note.length > REQUEST_NOTE_MAX) throw invalid({ note: `Keep this under ${REQUEST_NOTE_MAX} characters.` });
    await writeTx(tx, d, { facts: right ? "right" : "wrong", factsNote: note });
    return row.id;
  });
}

/** For Home: drafts the person is asked to check. Whoever answers requests sees them with the design team. */
export async function listMyDrafts(actor: Actor | null): Promise<{ id: string; what: string }[]> {
  return read(actor, VIEW, "communication_request.drafts_listed", (r) => r.length, async (tx, a) => (can(a, MANAGE) ? [] : listDraftsToCheck(tx, a.userId)));
}

/** Something more to make for a request that has its yes, given to the person adding it. */
export async function addJob(actor: Actor | null, requestId: string, kind: JobKind) {
  return change(actor, MANAGE, "communication_request.job_added", async (tx, a) => {
    const row = isId(requestId) ? await lockRequestTx(tx, requestId) : null;
    if (!row) throw gone();
    if (!JOB_KINDS.includes(kind) || row.state !== "accepted") throw changed();
    const added = await tx.insert(communicationJob).values({ id: uuidv7(), requestId, kind, ownerId: a.userId }).onConflictDoNothing().returning({ id: communicationJob.id });
    if (added.length === 0) throw changed();
    return requestId;
  });
}

/** Takes something to make off a request, with its brief. */
export async function removeJob(actor: Actor | null, jobId: string) {
  return change(actor, MANAGE, "communication_request.job_removed", async (tx) => {
    const job = isId(jobId) ? await findJob(tx, jobId) : null;
    if (!job || !(await lockRequestTx(tx, job.requestId))) throw gone();
    await tx.delete(communicationJob).where(eq(communicationJob.id, jobId));
    return job.requestId;
  });
}

export type ItemDesign = { requestId: string; step: DesignStep } | null;

/** The design of something on the plan: it lives on the item's request. */
export async function getItemDesign(actor: Actor | null, itemId: string, now: Date = new Date()): Promise<ItemDesign> {
  return read<ItemDesign>(actor, MANAGE, "communication_request.item_design_viewed", (r) => (r ? 1 : 0), async (tx) => {
    const [d] = isId(itemId) ? await listDesignJobs(tx, { itemIds: [itemId] }, churchDate(now)) : [];
    return d ? { requestId: d.requestId, step: stepOf(d) } : null;
  });
}

/** Adds design to something on the plan. One nobody sent a request for gets a request, so there is one place for it. */
export async function addDesignToItem(actor: Actor | null, itemId: string, now: Date = new Date()) {
  return change(actor, MANAGE, "communication_request.design_added", async (tx, a) => {
    const item = isId(itemId) ? await readItem(tx, itemId) : null;
    if (!item) throw new Refusal("not_found", ITEM_GONE);
    let requestId = (await requestForItem(tx, itemId))?.id;
    if (!requestId) {
      requestId = uuidv7();
      const answers = { ...blankAnswers(), needs: ["tell", "design"], when: item.eventDate ? "date" : "none", time: item.eventTime ?? "", text: item.level === null && item.notes ? { words: item.notes.slice(0, LINES_MAX) } : {} };
      await tx.insert(communicationRequest).values({ id: requestId, requestedBy: a.userId, what: item.title, audience: item.audience, onDate: item.eventDate, state: "accepted", itemId, handledBy: a.userId, answers, answerSeenAt: now });
    }
    await tx.insert(communicationJob).values({ id: uuidv7(), requestId, kind: "design", ownerId: a.userId }).onConflictDoNothing();
    return requestId;
  });
}
