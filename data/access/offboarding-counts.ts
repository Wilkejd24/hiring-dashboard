// The late leaving steps the menu and Home count, for those who may see them.

import { can } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import type { UserActor } from "./index";
import { namesTx, viewRunTx, lateTasks } from "./offboarding-view";
import { runsSeenTx } from "./offboarding";

/** Ids of the late steps on offboardings this person may see. Never one of their own leaving. */
export async function lateLeavingTx(tx: Tx, actor: UserActor, today: string, now: Date): Promise<string[]> {
  const viewer = { userId: actor.userId, admin: can(actor, "user.manage"), actor };
  const runs = await runsSeenTx(tx, viewer, true);
  if (runs.length === 0) return [];
  const names = await namesTx(tx);
  const late: string[] = [];
  for (const run of runs) late.push(...lateTasks(await viewRunTx(tx, actor, run, names, now), today).map((t) => t.id));
  return late;
}
