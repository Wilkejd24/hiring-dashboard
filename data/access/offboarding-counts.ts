// The late leaving steps the menu and Home count, for those who may see them.

import { and, eq } from "drizzle-orm";
import { can } from "@/data/identity/permissions";
import { offboarding } from "@/data/offboarding/run-schema";
import { getDb, type Tx } from "@/data/platform/db";
import { churchDate } from "@/data/core/church-date";
import { withCountAccess, type Actor, type UserActor } from "./index";
import { namesTx, viewRunTx, lateTasks } from "./offboarding-view";
import { runsSeenTx } from "./offboarding";
import { unfinished } from "./offboarding-open";

/** Ids of the late steps on offboardings this person may see. Never one of their own leaving. */
export async function lateLeavingTx(tx: Tx, actor: UserActor, today: string, now: Date): Promise<string[]> {
  const viewer = { userId: actor.userId, admin: can(actor, "user.manage"), actor };
  const runs = await runsSeenTx(tx, viewer, now);
  if (runs.length === 0) return [];
  const names = await namesTx(tx);
  const late: string[] = [];
  for (const run of runs) late.push(...lateTasks(await viewRunTx(tx, actor, run, names, now), today).map((t) => t.id));
  return late;
}

/**
 * The same for someone with no Onboarding module who runs one: late leaving steps only, less those already listed.
 * Everyone may ask; what is counted follows who they are.
 */
export async function countLateLeaving(actor: Actor | null, listed: readonly string[] = [], now: Date = new Date()): Promise<number> {
  // Asked for people who almost never run one: one question before the gate.
  if (actor?.kind === "user" && !can(actor, "user.manage")) {
    const [run] = await getDb().select({ id: offboarding.id }).from(offboarding).where(and(unfinished(now), eq(offboarding.runnerId, actor.userId))).limit(1);
    if (!run) return 0;
  }
  return withCountAccess(actor, { permission: "time_off.use", action: "offboarding.counted", record: { type: "offboarding" } }, async (tx, a) => {
    return (await lateLeavingTx(tx, a, churchDate(now), now)).filter((id) => !listed.includes(id)).length;
  });
}
