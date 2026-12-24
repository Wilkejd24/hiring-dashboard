import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { user } from "@/src/core/schema";
import { can, communicationsOpenFor, type Permission } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import { isDay } from "@/src/communications/days";
import {
  afterChanges,
  BRIEF_TEXT_MAX,
  DESIGN_STATES,
  FILE_TYPES,
  SIZES,
  touchedBy,
  type BriefValues,
  type DesignState,
  type DesignStep,
  type Facts,
} from "@/src/communications/design";
import { REQUEST_NOTE_MAX } from "@/src/communications/model";
import { readDesignUrl, readItem, readOpenTo } from "@/src/communications/plan";
import { blankAnswers, JOB_KINDS, type JobKind } from "@/src/communications/request";
import { findJob, listDraftsToCheck, lockRequestTx, requestForItem, type RequestRow } from "@/src/communications/request-queries";
import { communicationDesignWork, communicationJob, communicationRequest } from "@/src/communications/schema";
import { listDesignJobs, stepOf, type DesignJobNow } from "@/src/communications/work";
import { change, read, REQUEST_GONE } from "./communication-requests";
import { changed, invalid, ITEM_GONE, Refusal } from "./communications";
import type { Actor, UserActor } from "./index";

/**
 * Story 22.7: the design job of a request. Whoever has the job, or handles requests, writes the brief and moves it
 * along; only someone who handles requests approves. The asker sees the draft and says whether the facts are right,
 * which decides nothing by itself. Nothing is sent anywhere. Events hold ids and counts only, never the brief's words.
 */

const VIEW: Permission = "communications.view";
const MANAGE: Permission = "communications.manage";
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
  /** The draft that waits for a yes; "" when there is none, or no link to it. */
  draftLink: string;
  facts: Facts | null;
  factsNote: string;
  /** The asker is asked about the facts: they can open the module, and do not approve drafts themselves. */
  askerChecks: boolean;
  /** For whoever works on it; null for the asker. */
  work: { values: BriefValues; designUrl: string; canApprove: boolean } | null;
};

const versionOf = (d: DesignJobNow) => d.stored?.updatedAt.toISOString() ?? "";

async function asksAbout(tx: Tx, askerId: string) {
  const [asker] = await tx.select().from(user).where(eq(user.id, askerId));
  if (!asker?.active) return false;
  const who = { appRole: asker.appRole, communicationsAccess: asker.communicationsAccess } as Parameters<typeof can>[0] & object;
  return !can(who, MANAGE) && communicationsOpenFor(await readOpenTo(tx), who);
}

/** The design of a request the caller has already been allowed to read, or null when it has none. */
export async function readDesignTx(tx: Tx, a: UserActor, row: RequestRow, ownerId: string | undefined, today: string): Promise<DesignView | null> {
  const [d] = await listDesignJobs(tx, { requestIds: [row.id] }, today);
  if (!d) return null;
  const { now, stored } = d;
  const canApprove = can(a, MANAGE);
  const drafted = now.state === "draft_back";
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
    draftLink: drafted ? stored!.draftLink : "",
    facts: drafted ? stored!.facts : null,
    factsNote: drafted ? stored!.factsNote : "",
    askerChecks: await asksAbout(tx, row.requestedBy),
    work: canApprove || ownerId === a.userId ? { values: now.values, designUrl: await readDesignUrl(tx), canApprove } : null,
  };
}

export type Brief = { requestId: string; what: string; design: DesignView; values: BriefValues; designUrl: string };

/** The brief to change, for whoever works on the design; to anyone else it isn't there. */
export async function getBrief(actor: Actor | null, requestId: string, now: Date = new Date()): Promise<Brief | null> {
  return read<Brief | null>(actor, VIEW, "communication_request.brief_viewed", (r) => (r ? 1 : 0), async (tx, a) => {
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
  if (at.job.ownerId !== a.userId && !can(a, MANAGE)) throw gone();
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
  return change(actor, VIEW, "communication_request.brief_saved", async (tx, a) => {
    const today = churchDate(now);
    const { row, d } = await lockForWorkTx(tx, a, jobId, input?.version, today);
    const values = cleanBrief(input.values, d.now.values, today);
    const sent = d.now.state !== "to_send";
    await writeTx(tx, d, {
      state: d.now.state,
      brief: { ...d.stored?.brief, values, touched: touchedBy(d.now.values, values, d.stored?.brief.touched ?? []) },
      ...(sent ? { firstDraftOn: values.firstDraftOn, finalOn: values.finalOn } : {}),
    });
    return row.id;
  });
}

const cleanLink = (value: unknown) => {
  const link = text(value);
  if (link && (link.length > LINK_MAX || !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(link))) throw invalid({ link: "Paste the whole link, starting with https://" });
  return link;
};

const NO_DRAFT = { draftLink: "", facts: null, factsNote: "" };

/** Which steps lead where: on, or back to put a mistake right. */
const MOVES: Record<DesignState, DesignState[]> = { to_send: ["with_design", "draft_back"], with_design: ["to_send", "draft_back"], draft_back: ["with_design", "approved"], approved: ["draft_back"] };

/** Moves the design along. `link`: where the draft is, or, when approving, where the finished files are. */
export async function moveDesign(actor: Actor | null, jobId: string, version: string, to: DesignState, link: string, now: Date = new Date()) {
  return change(actor, VIEW, "communication_request.design_moved", async (tx, a) => {
    const today = churchDate(now);
    const { row, d } = await lockForWorkTx(tx, a, jobId, version, today);
    const at = d.now.state;
    if (!DESIGN_STATES.includes(to) || !MOVES[at].includes(to)) throw changed();
    // One person says yes: whoever handles requests.
    if ((to === "approved" || at === "approved") && !can(a, MANAGE)) throw new Refusal("forbidden", "Only someone who answers requests can approve a design.");
    const { values } = d.now;
    if (to === "to_send") await writeTx(tx, d, { state: to, sentOn: null, firstDraftOn: null, finalOn: null });
    if (to === "with_design" && at === "to_send")
      // What was on screen when it went is what was sent.
      await writeTx(tx, d, { state: to, sentOn: today, firstDraftOn: values.firstDraftOn, finalOn: values.finalOn, brief: { ...d.stored?.brief, values } });
    // Changes are wanted: the next draft is a new one to look at.
    if (to === "with_design" && at === "draft_back") await writeTx(tx, d, { state: to, ...afterChanges(d.now.finalOn, today, d.from.answers.text.size), ...NO_DRAFT });
    if (to === "draft_back" && at !== "approved") await writeTx(tx, d, { state: to, firstDraftOn: values.firstDraftOn, finalOn: values.finalOn, ...NO_DRAFT, draftLink: cleanLink(link) });
    if (at === "approved") await writeTx(tx, d, { state: to });
    if (to === "approved" || at === "approved") {
      const files = to === "approved" ? cleanLink(link) : "";
      if (to === "approved") await writeTx(tx, d, { state: to });
      await tx.update(communicationJob).set({ doneOn: to === "approved" ? today : null, link: files, updatedAt: new Date() }).where(eq(communicationJob.id, d.jobId));
      if (files && row.requestedBy !== a.userId) await tx.update(communicationRequest).set({ answerSeenAt: null }).where(eq(communicationRequest.id, row.id));
    }
    return row.id;
  });
}

/** The asker says whether the facts on the draft are right. They may change their mind until it is decided. */
export async function checkFacts(actor: Actor | null, jobId: string, version: string, input: { right: boolean; note: string }, now: Date = new Date()) {
  return change(actor, VIEW, "communication_request.facts_checked", async (tx, a) => {
    const { row, d, fresh } = await lockTx(tx, jobId, version, churchDate(now));
    if (row.requestedBy !== a.userId) throw gone();
    fresh();
    if (d.now.state !== "draft_back" || !d.stored?.draftLink) throw changed();
    const right = input?.right === true;
    const note = right ? "" : text(input?.note);
    if (!right && !note) throw invalid({ note: "Say what is wrong." });
    if (note.length > REQUEST_NOTE_MAX) throw invalid({ note: `Keep this under ${REQUEST_NOTE_MAX} characters.` });
    await writeTx(tx, d, { facts: right ? "right" : "wrong", factsNote: note });
    return row.id;
  });
}

/** For Home: drafts the person is asked to check. Whoever answers requests approves them instead. */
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
      const answers = { ...blankAnswers(), needs: ["tell", "design"], when: item.eventDate ? "date" : "none", time: item.eventTime ?? "" };
      await tx.insert(communicationRequest).values({ id: requestId, requestedBy: a.userId, what: item.title, audience: item.audience, onDate: item.eventDate, state: "accepted", itemId, handledBy: a.userId, answers, answerSeenAt: now });
    }
    await tx.insert(communicationJob).values({ id: uuidv7(), requestId, kind: "design", ownerId: a.userId }).onConflictDoNothing();
    return requestId;
  });
}
