/**
 * Story 26.4: someone's offboarding. Seeing and running one is for Portal admins and whoever runs it, never the person
 * leaving (./offboarding-door). Starting one is for Portal admins. The log gets ids and the kind of change only.
 */

import { and, desc, eq, ne, notInArray } from "drizzle-orm";
import * as z from "zod";
import { churchDate } from "@/data/core/church-date";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { user } from "@/data/core/schema";
import { offboarding } from "@/data/offboarding/run-schema";
import { startSchema } from "@/data/offboarding/run-input";
import { startRunTx } from "@/data/offboarding/runs";
import { getDb, type Tx } from "@/data/platform/db";
import { assertAccess, withAccess, type Actor } from "./index";
import { RUN_RECORD, recordRunTx, runForTx, runViewerTx, type RunViewer } from "./offboarding-door";
import { unfinished } from "./offboarding-open";
import { runPeopleTx, type RunPeople } from "./offboarding-people";
import { namesTx, viewRunTx, type RunView } from "./offboarding-view";
import { hiringResult, permissionFirst } from "./roles";

export type { Named } from "./offboarding-people";
export type { RunView, TaskView } from "./offboarding-view";
export type OffboardingPage = RunView & RunPeople & { mayManageAccess: boolean; today: string };

const STARTED = "offboarding.started";
const PERMISSION = "user.manage" as const;

export async function startOffboarding(actor: Actor | null, input: unknown, now: Date = new Date()): Promise<ActionResult<{ id: string }>> {
  const refused = await permissionFirst<{ id: string }>(actor, PERMISSION, STARTED, { type: RUN_RECORD });
  if (refused) return refused;
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  try {
    const id = await withAccess<string>(actor, { permission: PERMISSION, action: STARTED, record: { type: RUN_RECORD, id: (made) => made } }, (tx, a) => startRunTx(tx, a.userId, parsed.data, churchDate(now)));
    return ok({ id: id! });
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Story 26.7: what the page is sent of what the portal still lists. Only a Portal admin is told whose interviews and
 * which links, as on the leaving step; anyone else only that something is left. Money is for a Portal admin, once
 * the person can no longer sign in.
 */
function withoutNames(view: RunView, admin: boolean): RunView {
  const listed = admin ? view.listed : { ...view.listed, links: [], interviews: [], hiddenLinks: view.listed.links.length + view.listed.hiddenLinks, hiddenInterviews: view.listed.interviews.length + view.listed.hiddenInterviews };
  return { ...view, listed, receipts: admin && !view.person.active ? view.receipts : { ...view.receipts, totalCents: 0 } };
}

/** One offboarding, for its page. Null for one that isn't there and one that isn't theirs, alike. */
export async function getOffboarding(actor: Actor | null, runId: string, now: Date = new Date()): Promise<OffboardingPage | null> {
  return getDb().transaction(async (tx) => {
    const viewer = await runViewerTx(tx, actor);
    const run = await runForTx(tx, viewer, runId);
    if (!run) {
      // A try at one that isn't theirs is kept, as for any refusal; the answer is that of an address never used.
      if (viewer) await recordRunTx(tx, viewer.userId, "offboarding.viewed", z.uuid().safeParse(runId).success ? runId : null, { rule: "not_yours" }, "refused");
      return null;
    }
    const view = await viewRunTx(tx, viewer!.actor, run, await namesTx(tx), now);
    await recordRunTx(tx, viewer!.userId, "offboarding.viewed", run.id);
    const people = await runPeopleTx(tx, view);
    return { ...withoutNames(view, viewer!.admin), ...people, mayManageAccess: viewer!.admin, today: churchDate(now) };
  });
}

/** Which offboardings this person may see. Never one of their own. */
const seenBy = (viewer: RunViewer) => and(ne(offboarding.personId, viewer.userId), viewer.admin ? undefined : eq(offboarding.runnerId, viewer.userId));
const newestFirst = [desc(offboarding.createdAt), desc(offboarding.id)];

/** Those this person may see that still have a step open at `openAt`, newest first. */
export async function runsSeenTx(tx: Tx, viewer: RunViewer, openAt: Date) {
  return tx.select().from(offboarding).where(and(seenBy(viewer), unfinished(openAt))).orderBy(...newestFirst);
}

/** A finished one on the first page: nothing else of it is read until it is opened. */
export type FinishedRun = { id: string; personId: string; name: string; lastDay: string; stayed: boolean };
export type RunList = { runs: RunView[]; finished: FinishedRun[]; admin: boolean; today: string };

async function finishedTx(tx: Tx, viewer: RunViewer, openIds: string[]): Promise<FinishedRun[]> {
  const rows = await tx
    .select({ id: offboarding.id, personId: offboarding.personId, name: user.name, lastDay: offboarding.lastDay, endedAt: offboarding.endedAt })
    .from(offboarding)
    .innerJoin(user, eq(user.id, offboarding.personId))
    .where(and(seenBy(viewer), openIds.length ? notInArray(offboarding.id, openIds) : undefined))
    .orderBy(...newestFirst);
  return rows.map(({ endedAt, ...row }) => ({ ...row, stayed: endedAt !== null }));
}

/** For the module's first page. Event `offboarding.listed`, only when there is something to see. */
export async function listOffboardings(actor: Actor | null, now: Date = new Date()): Promise<RunList> {
  return getDb().transaction(async (tx) => {
    const viewer = await runViewerTx(tx, actor);
    const found = viewer ? await runsSeenTx(tx, viewer, now) : [];
    const finished = viewer ? await finishedTx(tx, viewer, found.map((r) => r.id)) : [];
    const names = found.length ? await namesTx(tx) : new Map();
    const runs: RunView[] = [];
    for (const run of found) runs.push(await viewRunTx(tx, viewer!.actor, run, names, now));
    const count = runs.length + finished.length;
    if (count) await recordRunTx(tx, viewer!.userId, "offboarding.listed", null, { count });
    return { runs, finished, admin: viewer?.admin ?? false, today: churchDate(now) };
  });
}

/** The newest offboarding of one person still under way, for their page in Settings, People. */
export async function getPersonOffboarding(actor: Actor | null, personId: string, now: Date = new Date()): Promise<{ id: string; done: number; total: number } | null> {
  await assertAccess(actor, { permission: PERMISSION, action: "user.viewed", record: { type: "user", id: personId } });
  return getDb().transaction(async (tx) => {
    const viewer = await runViewerTx(tx, actor);
    if (!viewer) return null;
    const run = (await runsSeenTx(tx, viewer, now)).find((r) => r.personId === personId);
    if (!run) return null;
    const view = await viewRunTx(tx, viewer.actor, run, await namesTx(tx), now);
    return view.finished ? null : { id: run.id, done: view.done, total: view.total };
  });
}
