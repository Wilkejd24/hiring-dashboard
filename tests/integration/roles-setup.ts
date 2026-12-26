// Shared setup for the role tests.

import { eq } from "drizzle-orm";
import { beforeEach } from "vitest";
import { application, roleSetupVersion } from "@/data/hiring/schema";
import { type SetupDefinition } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, resetDatabase } from "./helpers";

export async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  return { hm, interviewer, admin };
}

export async function versions(roleId: string) {
  return getDb()
    .select()
    .from(roleSetupVersion)
    .where(eq(roleSetupVersion.roleId, roleId))
    .orderBy(roleSetupVersion.version);
}

export async function current(roleId: string): Promise<SetupDefinition> {
  const all = await versions(roleId);
  return all.at(-1)!.definition;
}

export const withStages = (def: SetupDefinition, stages: SetupDefinition["stages"]): SetupDefinition => ({ ...def, stages });

/** Story 2.3 owns outcomes; tests seed them directly. */
export async function decline(applicationId: string) {
  await getDb()
    .update(application)
    .set({ outcome: "declined", outcomeReason: "Seeded for the test", decidedAt: new Date() })
    .where(eq(application.id, applicationId));
}

export async function moveTo(applicationId: string, stageId: string) {
  await getDb().update(application).set({ stageId }).where(eq(application.id, applicationId));
}

export function suiteHooks() {
  beforeEach(resetDatabase);
}
