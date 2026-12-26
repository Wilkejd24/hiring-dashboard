import { eq } from "drizzle-orm";
import { answerKeys, stepKeys, type Progress, type ProgressItem, type ProgressState } from "@/data/core/getting-started-model";
import { gettingStarted } from "@/data/core/portal-schema";
import { getDb } from "@/data/platform/db";
import type { UserActor } from "./index";

/**
 * How far the signed-in person is with "Getting started" (story 19.10). The person comes from the actor, never the
 * request, so everyone reads and changes only their own. It says nothing about anyone else, so no permission is needed
 * and no event is recorded.
 */

export async function readProgress(actor: UserActor): Promise<Progress> {
  const rows = await getDb().select({ item: gettingStarted.item, state: gettingStarted.state }).from(gettingStarted).where(eq(gettingStarted.userId, actor.userId));
  return Object.fromEntries(rows.map((r) => [r.item, r.state]));
}

const isItem = (item: unknown): item is ProgressItem => ([...stepKeys, ...answerKeys] as unknown[]).includes(item);

/** Again is no change, and a step once done is never turned back into skipped. False: there is no such item. */
export async function saveProgress(actor: UserActor, item: unknown, state: ProgressState = "done"): Promise<boolean> {
  if (!isItem(item)) return false;
  const insert = getDb().insert(gettingStarted).values({ userId: actor.userId, item, state });
  await (state === "done" ? insert.onConflictDoUpdate({ target: [gettingStarted.userId, gettingStarted.item], set: { state } }) : insert.onConflictDoNothing());
  return true;
}

/** Story 19.19: forgets it all, so the walkthrough is as on the first day. Only one's own, and only this. */
export async function clearProgress(actor: UserActor): Promise<void> {
  await getDb().delete(gettingStarted).where(eq(gettingStarted.userId, actor.userId));
}
