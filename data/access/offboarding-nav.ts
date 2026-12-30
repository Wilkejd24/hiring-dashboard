// Story 26.5: whether the menu says anything about leaving to this person. It reads no name and writes no line.

import { eq } from "drizzle-orm";
import { can } from "@/data/identity/permissions";
import { offboarding } from "@/data/offboarding/run-schema";
import { getDb } from "@/data/platform/db";
import type { UserActor } from "./index";

/** Portal admins, and whoever runs one. */
export async function seesLeaving(actor: UserActor): Promise<boolean> {
  if (can(actor, "user.manage")) return true;
  const [found] = await getDb().select({ id: offboarding.id }).from(offboarding).where(eq(offboarding.runnerId, actor.userId)).limit(1);
  return !!found;
}
