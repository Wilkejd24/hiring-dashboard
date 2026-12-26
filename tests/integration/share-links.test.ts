// Creating, changing and revoking a share link.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { declineApplication } from "@/data/access/moves";
import { getReviewCandidate, openShareLink } from "@/data/access/review";
import { changeRoleStatus } from "@/data/access/roles";
import { createShareLink, listShareLinks, revokeShareLink, setShareLinkCandidates, shareAddress } from "@/data/access/share-links";
import { hashLinkToken } from "@/data/core/review-session";
import { applicationHistory, shareLink, shareLinkApplication } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, openRole, ownerDb } from "./helpers";
import { setup, created, events, viewer, suiteHooks } from "./share-links-setup";

describe("share links (staff)", () => {
  suiteHooks();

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
});
