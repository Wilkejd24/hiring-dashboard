// The people and the offboarding the offboarding tests start from. Everyone here is made up.

import { startOffboarding } from "@/data/access/offboarding";
import { setStaffJob } from "@/data/access/staff-jobs";
import { possessionKinds } from "@/data/offboarding/possession-kinds";
import { actorFor, addUser } from "./helpers";

/** Monday, January 4, 2027, mid-morning at the church. */
export const NOW = new Date("2027-01-04T16:00:00Z");
export const TODAY = "2027-01-04";
export const LAST_DAY = "2027-01-14";

export async function people() {
  const ada = await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" });
  const morgan = await addUser({ email: "morgan@example.org", name: "Morgan Sample", appRole: "staff" });
  const kelly = await addUser({ email: "kelly@example.org", name: "Kelly Office", appRole: "staff" });
  const hal = await addUser({ email: "hal@example.org", name: "Hal Manager", appRole: "hiring_manager" });
  /** The one leaving, a Portal admin. */
  const robin = await addUser({ email: "robin@example.org", name: "Robin Example", appRole: "admin" });
  const admin = actorFor(ada);
  await setStaffJob(admin, "office", kelly.id);
  return { admin, runner: actorFor(morgan), office: actorFor(kelly), manager: actorFor(hal), leaver: actorFor(robin), ids: { admin: ada.id, runner: morgan.id, office: kelly.id, manager: hal.id, leaver: robin.id } };
}

export type People = Awaited<ReturnType<typeof people>>;

export async function start(p: People, more: { lastDay?: string; has?: readonly string[]; runnerId?: string; personId?: string } = {}, now = NOW) {
  const result = await startOffboarding(p.admin, { personId: p.ids.leaver, lastDay: LAST_DAY, runnerId: p.ids.runner, has: possessionKinds, ...more }, now);
  if (!result.ok) throw new Error(result.error.message);
  return result.data.id;
}
