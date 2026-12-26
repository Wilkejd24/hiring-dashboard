// Shared setup for the rating and move tests.

import { eq } from "drizzle-orm";
import { getRole } from "@/data/access/roles";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, openRole } from "./helpers";

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const stages = (await getRole(hm, role.id))!.role.currentVersion.definition.stages;
  return { hm, chad, admin, role, sam, stages };
}

export async function row(applicationId: string) {
  const [found] = await getDb().select().from(application).where(eq(application.id, applicationId));
  return found;
}

export const REASON_REQUIRED = { ok: false, error: { code: "invalid_input", fields: { reason: "Enter a reason." } } };
