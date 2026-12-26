import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { declineApplication, recordHire } from "@/data/access/moves";
import { emailedAttachmentsText, openedThroughLinkText } from "@/app/(staff)/roles/[roleId]/share-link-text";
import { getReviewCandidate, nameViewer, openShareLink } from "@/data/access/review";
import { changeRoleStatus } from "@/data/access/roles";
import { createShareLink, listShareLinks, revokeShareLink, setShareLinkCandidates, shareAddress } from "@/data/access/share-links";
import { hashLinkToken } from "@/data/core/review-session";
import { applicationHistory, shareLink, shareLinkApplication, shareLinkViewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";

/** Story 3.3, staff side (E03-REQ-15..25, 35, 51..53, T18): create, pick, list, revoke, role close-out. */

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
  const lou = await addCandidateOk(hm, role.id, { name: "Lou Park", email: "lou@example.org" });
  return { hm, admin, chad, role, sam, kim, lou };
}

async function created(actor: Parameters<typeof createShareLink>[0], roleId: string, applicationIds: string[], label = "Personnel committee") {
  const result = await createShareLink(actor, roleId, { label, applicationIds });
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.data;
}

const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);
const ENUMS = new Set(["revoked", "role_ended", "link", "link_dead", "not_on_link", "open", "filled", "closed", "on_hold", "share_link.manage", "candidate.view"]);

/** A named viewer on the link, through the real open and name steps. */
async function viewer(token: string) {
  const opened = await openShareLink(token, null);
  if (opened.kind !== "open") throw new Error("link not open");
  const named = await nameViewer({ kind: "pending", linkId: opened.linkId }, "Committee Member");
  if (!named.ok) throw new Error("name refused");
  return { kind: "link" as const, shareLinkId: opened.linkId, viewerId: named.viewerId };
}

describe("share links (staff)", () => {
  beforeEach(resetDatabase);

  it("E03-REQ-15, 16: creates an Active link; the token is returned once and only its SHA-256 is stored", async () => {
    const { hm, role, sam, kim } = await setup();
    const link = await created(hm, role.id, [sam, kim]);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(shareAddress("https://hiring.example.org/", link.token)).toBe(`https://hiring.example.org/r#${link.token}`);

    const [row] = await getDb().select().from(shareLink);
    expect(row).toMatchObject({ id: link.id, roleId: role.id, label: "Personnel committee", revokedAt: null, revokeReason: null, createdBy: hm.userId });
    expect(Buffer.from(row.tokenHash).equals(Buffer.from(await hashLinkToken(link.token)))).toBe(true);
    expect(JSON.stringify(row)).not.toContain(link.token);
    expect(await getDb().select().from(shareLinkApplication)).toHaveLength(2);

    const [event] = await events("share_link.created");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "share_link", recordId: link.id });
    expect(event.details).toEqual({ roleId: role.id, applicationIds: [sam, kim], applicationCount: 2 });
    // History `shared` on each picked application, with the link id only.
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "shared"));
    expect(history.map((h) => [h.applicationId, h.subjectId, h.toValue]).sort()).toEqual([[kim, link.id, null], [sam, link.id, null]].sort());

    const list = (await listShareLinks(hm, role.id))!;
    expect(list.links).toHaveLength(1);
    expect(list.links[0]).toMatchObject({ label: "Personnel committee", status: "active", candidateCount: 2, createdByName: "Hana Manager", viewers: [] });
  });

  it("E03-REQ-17: Draft, Filled and Closed roles are refused and nothing is written; On hold is allowed", async () => {
    const { hm, role, sam } = await setup();
    const { createRole } = await import("@/data/access/roles");
    const draft = await createRole(hm, { title: "Organist" });
    if (!draft.ok) throw new Error("draft");
    expect(await createShareLink(hm, draft.data.id, { label: "X", applicationIds: [sam] })).toMatchObject({ ok: false, error: { code: "role_not_shareable" } });

    expect(await changeRoleStatus(hm, role.id, { to: "on_hold" })).toMatchObject({ ok: true });
    expect(await createShareLink(hm, role.id, { label: "On hold", applicationIds: [sam] })).toMatchObject({ ok: true });

    const closed = await openRole(hm, "Custodian");
    const c1 = await addCandidateOk(hm, closed.id, { name: "Cal" });
    expect(await changeRoleStatus(hm, closed.id, { to: "closed", attachmentCount: 0, declineReason: "Role cut" })).toMatchObject({ ok: true });
    expect(await createShareLink(hm, closed.id, { label: "X", applicationIds: [c1] })).toMatchObject({ ok: false, error: { code: "role_not_shareable" } });

    const filled = await openRole(hm, "Secretary");
    const f1 = await addCandidateOk(hm, filled.id, { name: "Fay" });
    expect(await changeRoleStatus(hm, filled.id, { to: "filled", attachmentCount: 0, declineReason: "Filled" })).toMatchObject({ ok: true });
    expect(await createShareLink(hm, filled.id, { label: "X", applicationIds: [f1] })).toMatchObject({ ok: false, error: { code: "role_not_shareable" } });

    expect(await getDb().select().from(shareLink)).toHaveLength(1);
    expect(await events("share_link.created")).toHaveLength(1);
  });

  it("validation: a label of 1–60 characters and at least one candidate", async () => {
    const { hm, role, sam } = await setup();
    expect(await createShareLink(hm, role.id, { label: "  ", applicationIds: [sam] })).toMatchObject({ ok: false, error: { fields: { label: "Enter a label." } } });
    expect(await createShareLink(hm, role.id, { label: "x".repeat(61), applicationIds: [sam] })).toMatchObject({
      ok: false,
      error: { fields: { label: "Keep the label to 60 characters or fewer." } },
    });
    expect(await createShareLink(hm, role.id, { label: "Com\u0000mittee", applicationIds: [sam] })).toMatchObject({
      ok: false,
      error: { fields: { label: "Remove the unusual character from the label." } },
    });
    expect(await createShareLink(hm, role.id, { label: "Committee", applicationIds: [] })).toMatchObject({ ok: false, error: { fields: { applicationIds: "Pick at least one candidate." } } });
    expect(await getDb().select().from(shareLink)).toHaveLength(0);
  });

  it("E03-REQ-19, T18: a Declined application and another role's application are refused, in code and by the composite keys", async () => {
    const { hm, role, sam, kim } = await setup();
    expect(await declineApplication(hm, kim, { reason: "Not a fit" })).toMatchObject({ ok: true });
    expect(await createShareLink(hm, role.id, { label: "X", applicationIds: [sam, kim] })).toMatchObject({ ok: false, error: { code: "application_not_shareable" } });

    const other = await openRole(hm, "Organist");
    const ola = await addCandidateOk(hm, other.id, { name: "Ola" });
    expect(await createShareLink(hm, role.id, { label: "X", applicationIds: [ola] })).toMatchObject({ ok: false, error: { code: "application_not_shareable" } });
    const link = await created(hm, role.id, [sam]);
    expect(await setShareLinkCandidates(hm, link.id, { add: [ola] })).toMatchObject({ ok: false, error: { code: "application_not_shareable" } });
    expect(await setShareLinkCandidates(hm, link.id, { add: [kim] })).toMatchObject({ ok: false, error: { code: "application_not_shareable" } });

    // The database refuses a pick whose role differs from its link's or application's (T18).
    const insert = (roleId: string, applicationId: string) =>
      ownerDb().insert(shareLinkApplication).values({ shareLinkId: link.id, roleId, applicationId, addedBy: hm.userId });
    await expect(insert(role.id, ola)).rejects.toThrow();
    await expect(insert(other.id, ola)).rejects.toThrow();
  });

  it("E03-REQ-18: add and remove picks; history shared/unshared; event with ids and count; no change records nothing", async () => {
    const { hm, role, sam, kim, lou } = await setup();
    const link = await created(hm, role.id, [sam, kim]);
    expect(await setShareLinkCandidates(hm, link.id, { add: [lou], remove: [kim] })).toEqual({ ok: true, data: { applicationCount: 2 } });
    const picks = await getDb().select().from(shareLinkApplication);
    expect(picks.map((p) => p.applicationId).sort()).toEqual([sam, lou].sort());
    const [changed] = await events("share_link.candidates_changed");
    expect(changed.details).toEqual({ roleId: role.id, added: [lou], removed: [kim], applicationCount: 2 });
    const unshared = await getDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "unshared"));
    expect(unshared.map((h) => [h.applicationId, h.subjectId])).toEqual([[kim, link.id]]);

    expect(await setShareLinkCandidates(hm, link.id, { add: [sam], remove: [kim] })).toEqual({ ok: true, data: { applicationCount: 2 } });
    expect(await events("share_link.candidates_changed")).toHaveLength(1);
  });

  it("E03-REQ-21, 23: revoke stops the link; a revoked link refuses every change and a second revoke", async () => {
    const { hm, admin, role, sam, kim } = await setup();
    const link = await created(hm, role.id, [sam]);
    expect(await revokeShareLink(admin, link.id)).toEqual({ ok: true, data: { linkId: link.id } });
    const [row] = await getDb().select().from(shareLink);
    expect(row).toMatchObject({ revokeReason: "revoked", revokedBy: admin.userId });
    const [revoked] = await events("share_link.revoked");
    expect(revoked).toMatchObject({ actorUserId: admin.userId, recordId: link.id });
    expect(revoked.details).toEqual({ roleId: role.id, reason: "revoked", applicationCount: 1 });

    expect(await setShareLinkCandidates(hm, link.id, { add: [kim] })).toMatchObject({ ok: false, error: { code: "link_revoked" } });
    expect(await setShareLinkCandidates(hm, link.id, { remove: [sam] })).toMatchObject({ ok: false, error: { code: "link_revoked" } });
    expect(await revokeShareLink(hm, link.id)).toMatchObject({ ok: false, error: { code: "link_revoked" } });
    expect(await openShareLink(link.token, null)).toEqual({ kind: "dead" });
    expect((await listShareLinks(hm, role.id))!.links[0]).toMatchObject({ status: "revoked", revokeReason: "revoked" });
  });

  it("E03-REQ-20: Filled revokes every Active link of the role with one share_link.revoked event each; reopening a Closed role does not revive", async () => {
    const { hm, role, sam, kim } = await setup();
    const a = await created(hm, role.id, [sam], "Committee");
    const b = await created(hm, role.id, [kim], "Consistory");
    const c = await created(hm, role.id, [kim], "Old");
    await revokeShareLink(hm, c.id);
    expect(await changeRoleStatus(hm, role.id, { to: "closed", attachmentCount: 0, declineReason: "Paused" })).toMatchObject({ ok: true });
    const rows = await getDb().select().from(shareLink);
    expect(rows.filter((r) => r.revokeReason === "role_ended").map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
    const ended = (await events("share_link.revoked")).filter((e) => (e.details as { reason: string }).reason === "role_ended");
    expect(ended.map((e) => e.recordId).sort()).toEqual([a.id, b.id].sort());
    for (const e of ended) expect(e).toMatchObject({ actorUserId: hm.userId, outcome: "allowed" });

    expect(await changeRoleStatus(hm, role.id, { to: "open" })).toMatchObject({ ok: true });
    expect(await openShareLink(a.token, null)).toEqual({ kind: "dead" });
  });

  it("E03-REQ-20, INV-2: marking the role Filled kills a link a viewer is using", async () => {
    const { hm, role, sam } = await setup();
    const link = await created(hm, role.id, [sam]);
    const actor = await viewer(link.token);
    expect(await getReviewCandidate(actor, sam)).not.toBeNull();
    expect(await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0, declineReason: "Filled" })).toMatchObject({ ok: true });
    await expect(getReviewCandidate(actor, sam)).rejects.toThrow("This link no longer works.");
  });

  it("E03-REQ-53: an interviewer's create, change and revoke are refused and recorded; the interviewer reads the list", async () => {
    const { hm, chad, role, sam } = await setup();
    const link = await created(hm, role.id, [sam]);
    expect(await createShareLink(chad, role.id, { label: "X", applicationIds: [sam] })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await setShareLinkCandidates(chad, link.id, { remove: [sam] })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await revokeShareLink(chad, link.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused" && e.actorUserId === chad.userId);
    expect(refused.map((e) => e.action).sort()).toEqual(["share_link.candidates_changed", "share_link.created", "share_link.revoked"]);
    expect(await getDb().select().from(shareLink)).toHaveLength(1);

    const list = await listShareLinks(chad, role.id);
    expect(list!.links).toHaveLength(1);
    const [listed] = await events("share_link.listed");
    expect(listed).toMatchObject({ actorUserId: chad.userId, recordId: role.id, details: { count: 1, openedCount: 0 } });
  });

  it("E03-REQ-32: staff access functions refuse a LinkActor, and the refusal carries the link and viewer", async () => {
    const { hm, role, sam } = await setup();
    const link = await created(hm, role.id, [sam]);
    const actor = await viewer(link.token);
    expect(await revokeShareLink(actor, link.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await declineApplication(actor, sam, { reason: "x" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(getApplication(actor, sam)).rejects.toThrow();
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused" && e.actorUserId === null);
    expect(refused.length).toBeGreaterThanOrEqual(3);
    for (const e of refused) expect(e.details).toMatchObject({ actor: "link", shareLinkId: link.id, viewerId: actor.viewerId });
    expect(await getDb().select().from(shareLink).where(eq(shareLink.id, link.id))).toMatchObject([{ revokedAt: null }]);
  });

  it("E03-REQ-24, 35: viewers with first and last open; 'opened through a link' counts distinct candidates", async () => {
    const { hm, role, sam, kim, lou } = await setup();
    const link = await created(hm, role.id, [sam, kim, lou]);
    const actor = await viewer(link.token);
    await getReviewCandidate(actor, sam);
    await getReviewCandidate(actor, sam);
    await getReviewCandidate(actor, kim);
    const list = (await listShareLinks(hm, role.id))!;
    expect(list.openedCount).toBe(2);
    // The exact line the role page's card renders (OKR-3): 2 of 3 opened.
    expect(openedThroughLinkText(list.openedCount)).toBe("Opened through a link: 2");
    // Hiring manager, 2026-12-15: the emailed-attachment count shows beside it at all times.
    expect(emailedAttachmentsText(null)).toBe("Emailed attachments: entered when the role is Filled or Closed");
    expect(emailedAttachmentsText(0)).toBe("Emailed attachments: 0");
    expect(emailedAttachmentsText(3)).toBe("Emailed attachments: 3");
    const [v] = list.links[0].viewers;
    expect(v).toMatchObject({ id: actor.viewerId, name: "Committee Member" });
    expect(v.lastSeenAt.getTime()).toBeGreaterThanOrEqual(v.firstSeenAt.getTime());
  });

  it("E03-REQ-25: the profile shows labels of Active links holding the application only", async () => {
    const { hm, role, sam, kim } = await setup();
    const a = await created(hm, role.id, [sam], "Personnel committee");
    await created(hm, role.id, [sam, kim], "Consistory");
    const gone = await created(hm, role.id, [sam], "Old link");
    await revokeShareLink(hm, gone.id);
    expect((await getApplication(hm, sam))!.shareLinkLabels).toEqual(["Personnel committee", "Consistory"]);
    expect((await getApplication(hm, kim))!.shareLinkLabels).toEqual(["Consistory"]);
    await revokeShareLink(hm, a.id);
    expect((await getApplication(hm, sam))!.shareLinkLabels).toEqual(["Consistory"]);
  });

  it("Hired picks stay shown and counted; Declined drop from the count and the profile labels; any pick can be removed", async () => {
    const { hm, role, sam, kim, lou } = await setup();
    const link = await created(hm, role.id, [sam, kim, lou]);
    expect(await recordHire(hm, sam, { reason: "Consistory vote", startDate: HIRE_START })).toMatchObject({ ok: true });
    expect(await declineApplication(hm, kim, { reason: "Not a fit" })).toMatchObject({ ok: true });
    const before = (await listShareLinks(hm, role.id))!.links[0];
    expect(before.candidateCount).toBe(2);
    expect([...before.applicationIds].sort()).toEqual([sam, kim, lou].sort());
    expect((await getApplication(hm, sam))!.shareLinkLabels).toEqual(["Personnel committee"]);
    expect((await getApplication(hm, kim))!.shareLinkLabels).toEqual([]);

    expect(await setShareLinkCandidates(hm, link.id, { remove: [sam, kim] })).toEqual({ ok: true, data: { applicationCount: 1 } });
    expect((await listShareLinks(hm, role.id))!.links[0]).toMatchObject({ candidateCount: 1, applicationIds: [lou] });
    // Adding stays limited to open applications.
    expect(await setShareLinkCandidates(hm, link.id, { add: [sam] })).toMatchObject({ ok: false, error: { code: "application_not_shareable" } });
  });

  it("E03-REQ-24: the list shows the 50 most recently seen viewers and counts them all", async () => {
    const { hm, role, sam } = await setup();
    const link = await created(hm, role.id, [sam]);
    const base = Date.now() - 1_000_000;
    await getDb()
      .insert(shareLinkViewer)
      .values(
        Array.from({ length: 52 }, (_, i) => ({
          id: uuidv7(),
          shareLinkId: link.id,
          name: `Viewer ${i}`,
          firstSeenAt: new Date(base),
          lastSeenAt: new Date(base + i * 1000),
        })),
      );
    const [l] = (await listShareLinks(hm, role.id))!.links;
    expect(l.viewerCount).toBe(52);
    expect(l.viewers).toHaveLength(50);
    expect(l.viewers[0].name).toBe("Viewer 51");
    expect(l.viewers.at(-1)!.name).toBe("Viewer 2");
  });

  it("AD-4: staff share link events hold ids, enums and counts only (no token, hash, label)", async () => {
    const { hm, role, sam, kim } = await setup();
    const link = await created(hm, role.id, [sam], "Secret label");
    await setShareLinkCandidates(hm, link.id, { add: [kim] });
    await listShareLinks(hm, role.id);
    await revokeShareLink(hm, link.id);
    const all = await auditEvents();
    const text = JSON.stringify(all);
    expect(text).not.toContain(link.token);
    expect(text).not.toContain("Secret label");
    expect(text).not.toContain(Buffer.from(await hashLinkToken(link.token)).toString("hex"));
    for (const e of all.filter((e) => e.action.startsWith("share_link."))) expect(nonIdDetails(e.details as Record<string, unknown>, ENUMS)).toEqual([]);
  });

  it("unknown link and role ids answer not found", async () => {
    const { hm } = await setup();
    expect(await revokeShareLink(hm, uuidv7())).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await setShareLinkCandidates(hm, "nope", { add: [] })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await listShareLinks(hm, uuidv7())).toBeNull();
  });
});
