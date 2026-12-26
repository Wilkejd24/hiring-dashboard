// Who may, who opened a link, and what is recorded.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { declineApplication, recordHire } from "@/data/access/moves";
import { emailedAttachmentsText, openedThroughLinkText } from "@/app/(staff)/roles/[roleId]/share-link-text";
import { getReviewCandidate } from "@/data/access/review";
import { createShareLink, listShareLinks, revokeShareLink, setShareLinkCandidates } from "@/data/access/share-links";
import { hashLinkToken } from "@/data/core/review-session";
import { shareLink, shareLinkViewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, nonIdDetails } from "./helpers";
import { HIRE_START } from "./onboarding-helpers";
import { setup, created, events, ENUMS, viewer, suiteHooks } from "./share-links-setup";

describe("share links (staff)", () => {
  suiteHooks();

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
