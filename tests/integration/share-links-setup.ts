// Shared setup for the staff share link tests.

import { beforeEach } from "vitest";
import { nameViewer, openShareLink } from "@/data/access/review";
import { createShareLink } from "@/data/access/share-links";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

/** Story 3.3, staff side (E03-REQ-15..25, 35, 51..53, T18): create, pick, list, revoke, role close-out. */

export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
  const lou = await addCandidateOk(hm, role.id, { name: "Lou Park", email: "lou@example.org" });
  return { hm, admin, chad, role, sam, kim, lou };
}

export async function created(actor: Parameters<typeof createShareLink>[0], roleId: string, applicationIds: string[], label = "Personnel committee") {
  const result = await createShareLink(actor, roleId, { label, applicationIds });
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.data;
}

export const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

export const ENUMS = new Set(["revoked", "role_ended", "link", "link_dead", "not_on_link", "open", "filled", "closed", "on_hold", "share_link.manage", "candidate.view"]);

/** A named viewer on the link, through the real open and name steps. */
export async function viewer(token: string) {
  const opened = await openShareLink(token, null);
  if (opened.kind !== "open") throw new Error("link not open");
  const named = await nameViewer({ kind: "pending", linkId: opened.linkId }, "Committee Member");
  if (!named.ok) throw new Error("name refused");
  return { kind: "link" as const, shareLinkId: opened.linkId, viewerId: named.viewerId };
}

export function suiteHooks() {
  beforeEach(resetDatabase);
}
