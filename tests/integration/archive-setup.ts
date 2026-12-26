// Shared setup for the archive tests.

import { eq } from "drizzle-orm";
import { beforeEach } from "vitest";
import type { LinkActor } from "@/data/access";
import { nameViewer, openShareLink } from "@/data/access/review";
import { searchCandidates } from "@/data/access/search";
import { application } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, ownerDb, resetDatabase } from "./helpers";

/** Story 6.11 part 1 (E06-REQ-28..33, INV-1, INV-6, INV-9): archive and unarchive an applicant added by mistake. */

export const NOW = new Date("2026-12-15T18:00:00Z");

export const DAY = 86_400_000;

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const roleA = await openRole(hm, "Youth Pastor");
  const roleB = await openRole(hm, "Worship Leader");
  // Sam (the mistake) is in both roles; Kim stays visible.
  const sam = await addCandidateOk(hm, roleA.id, { name: "Sam Spam", email: "sam@example.org" });
  const samB = await addCandidateOk(hm, roleB.id, { name: "Sam Spam", email: "sam@example.org" });
  const kim = await addCandidateOk(hm, roleA.id, { name: "Kim Lee", email: "kim@example.org" });
  // Old enough to be flagged for no contact (14+ days).
  await ownerDb().update(application).set({ createdAt: new Date(NOW.getTime() - 20 * DAY) });
  const [row] = await getDb().select({ personId: application.personId }).from(application).where(eq(application.id, sam));
  return { hm, admin, chad, roleA, roleB, sam, samB, kim, personId: row.personId };
}

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

export async function linkHolder(token: string): Promise<LinkActor> {
  const opened = await openShareLink(token, null);
  if (opened.kind !== "open") throw new Error("not open");
  const named = await nameViewer({ kind: "pending", linkId: opened.linkId }, "Ruth Elder");
  if (!named.ok) throw new Error(named.message);
  return { kind: "link", shareLinkId: opened.linkId, viewerId: named.viewerId };
}

export const names = (outcome: Awaited<ReturnType<typeof searchCandidates>>) => (outcome.ok && outcome.data.status === "done" ? outcome.data.results.map((r) => r.name) : outcome);

export function suiteHooks() {
  beforeEach(resetDatabase);
}
