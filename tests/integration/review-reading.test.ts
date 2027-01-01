// What a viewer may read.

import { describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { GET as fileRoute } from "@/app/files/[token]/route";
import { issueReviewDocumentLink, openDocumentLink } from "@/data/access/document-links";
import { removeDocument, uploadDocument } from "@/data/access/documents";
import { declineApplication, recordWithdrawal } from "@/data/access/moves";
import { getReviewCandidate, getReviewList } from "@/data/access/review";
import { saveWriteup } from "@/data/access/writeups";
import { auditEvents } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { PDF, setup, named, events, suiteHooks } from "./review-setup";

describe("share link holders", () => {
  suiteHooks();

  it("E03-REQ-27: the list and candidate reads return exactly the allowed keys; never email, phone, notes, rating, stage, history", async () => {
    const { hm, token, sam, kim, role } = await setup();
    await saveWriteup(hm, sam, { summary: "Kind", strengths: "Teaches", concerns: "", questions: "Camp?", baseVersion: 0 });
    const doc = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    if (!doc.ok) throw new Error("upload");
    const actor = await named(token);

    const list = await getReviewList(actor);
    expect(Object.keys(list).sort()).toEqual(["candidates", "roleTitle"]);
    expect(list.roleTitle).toBe("Youth Pastor");
    expect(list.candidates.map((c) => Object.keys(c).sort())).toEqual([["applicationId", "name"], ["applicationId", "name"]]);
    expect(list.candidates.map((c) => c.applicationId).sort()).toEqual([sam, kim].sort());

    const c = (await getReviewCandidate(actor, sam))!;
    expect(Object.keys(c).sort()).toEqual(["applicationId", "documents", "name", "roleTitle", "videos", "writeup"]);
    expect(Object.keys(c.writeup!).sort()).toEqual(["concerns", "questions", "strengths", "summary"]);
    expect(c.documents.map((d) => Object.keys(d).sort())).toEqual([["fileName", "id", "mediaType", "sizeBytes"]]);
    expect(c).toMatchObject({ name: "Sam Rivera", roleTitle: "Youth Pastor", writeup: { summary: "Kind", questions: "Camp?" } });
    const text = JSON.stringify(c);
    for (const secret of ["sam@example.org", "555-0100", "5550100"]) expect(text).not.toContain(secret);
    expect((await getReviewCandidate(actor, kim))!.writeup).toBeNull();

    const [viewed] = await events("review.viewed");
    expect(viewed).toMatchObject({ actorUserId: null, outcome: "allowed", details: { actor: "link", shareLinkId: actor.shareLinkId, viewerId: actor.viewerId, candidateCount: 2 } });
    const [cv] = await events("review.candidate_viewed");
    expect(cv).toMatchObject({ recordType: "application", recordId: sam, details: { actor: "link", shareLinkId: actor.shareLinkId, viewerId: actor.viewerId, applicationId: sam, documentCount: 1, hasWriteup: true } });
    expect(role.id).toBeTruthy();
  });

  it("E03-REQ-28, T6: a declined or withdrawn pick drops off; a direct read is not found with a not_on_link refusal, like an unpicked one", async () => {
    const { hm, token, sam, kim, lou } = await setup();
    const actor = await named(token);
    await declineApplication(hm, sam, { reason: "Not a fit" });
    await recordWithdrawal(hm, kim, { reason: "Moved" });
    expect((await getReviewList(actor)).candidates).toEqual([]);
    expect(await getReviewCandidate(actor, sam)).toBeNull();
    expect(await getReviewCandidate(actor, lou)).toBeNull();
    expect(await getReviewCandidate(actor, uuidv7())).toBeNull();
    const beforeBad = (await auditEvents()).length;
    expect(await getReviewCandidate(actor, "not-an-id")).toBeNull();
    expect(await getReviewCandidate(actor, "x".repeat(100_000))).toBeNull();
    // An id that is not a UUID: not found with no audit event.
    expect((await auditEvents()).length).toBe(beforeBad);
    const refused = (await events("review.candidate_viewed")).filter((e) => e.outcome === "refused");
    expect(refused).toHaveLength(3);
    expect(refused[0].details).toMatchObject({ actor: "link", shareLinkId: actor.shareLinkId, viewerId: actor.viewerId, rule: "not_on_link", applicationId: sam });
  });

  it("E03-REQ-29, 30, AD-27: a picked document streams via a 5-minute link; another candidate's and a removed document are refused and recorded", async () => {
    const { hm, token, sam, lou } = await setup();
    const picked = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    const old = await uploadDocument(hm, sam, { name: "Old.pdf", bytes: PDF });
    const other = await uploadDocument(hm, lou, { name: "Lou.pdf", bytes: PDF });
    if (!picked.ok || !old.ok || !other.ok) throw new Error("upload");
    await removeDocument(hm, old.data.documentId);
    const actor = await named(token);

    const now = new Date();
    const link = await issueReviewDocumentLink(actor, picked.data.documentId, "inline", now);
    if (!link.ok) throw new Error(JSON.stringify(link));
    expect(link.data.expiresAt.getTime() - now.getTime()).toBeLessThanOrEqual(300_000);
    const response = await fileRoute(new Request(`${TEST_BASE_URL}${link.data.url}`), { params: Promise.resolve({ token: link.data.url.slice("/files/".length) }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    const [previewed] = await events("document.previewed");
    expect(previewed).toMatchObject({ actorUserId: null, recordId: picked.data.documentId, details: { actor: "link", shareLinkId: actor.shareLinkId, viewerId: actor.viewerId, applicationId: sam } });

    expect(await issueReviewDocumentLink(actor, other.data.documentId, "attachment")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await issueReviewDocumentLink(actor, old.data.documentId, "attachment")).toMatchObject({ ok: false, error: { code: "not_found" } });
    const refused = (await events("document.downloaded")).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => e.recordId)).toEqual([other.data.documentId, old.data.documentId]);
    for (const e of refused) expect(e.details).toMatchObject({ actor: "link", shareLinkId: actor.shareLinkId, viewerId: actor.viewerId, rule: "not_on_link" });

    // A file link issued before the document was removed is refused on open.
    const later = await issueReviewDocumentLink(actor, picked.data.documentId, "attachment");
    if (!later.ok) throw new Error("x");
    await removeDocument(hm, picked.data.documentId);
    expect(await openDocumentLink(later.data.url.slice(7))).toMatchObject({ ok: false, status: 404 });
  });

  it("ids from the URL: an uppercase application id is read as lowercase (and counted); a bad document id is not found with no event", async () => {
    const { hm, token, sam, role } = await setup();
    const actor = await named(token);
    const c = await getReviewCandidate(actor, sam.toUpperCase());
    expect(c?.applicationId).toBe(sam);
    const [viewed] = await events("review.candidate_viewed");
    expect(viewed.recordId).toBe(sam);
    const { listShareLinks } = await import("@/data/access/share-links");
    expect((await listShareLinks(hm, role.id))!.openedCount).toBe(1);

    const before = (await auditEvents()).length;
    expect(await issueReviewDocumentLink(actor, "not-a-document", "inline")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await issueReviewDocumentLink(actor, "y".repeat(50_000), "attachment")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await auditEvents()).length).toBe(before);
  });

  it("AD-27: a file link's viewer must be on the link; a removed document is refused with rule removed", async () => {
    const { hm, token, sam, linkId } = await setup();
    const doc = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    if (!doc.ok) throw new Error("upload");
    const actor = await named(token);
    const { signFileLink } = await import("@/data/core/file-link");
    const forgedViewer = await signFileLink({ d: doc.data.documentId, disp: "inline", l: linkId, v: uuidv7() }, new Date());
    expect(await openDocumentLink(forgedViewer.token)).toMatchObject({ ok: false, status: 410 });
    const issued = await issueReviewDocumentLink(actor, doc.data.documentId, "inline");
    if (!issued.ok) throw new Error("x");
    await removeDocument(hm, doc.data.documentId);
    expect(await openDocumentLink(issued.data.url.slice(7))).toMatchObject({ ok: false, status: 404 });
    const refused = (await events("document.previewed")).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => (e.details as { rule: string }).rule)).toEqual(["link_dead", "removed"]);
    expect(refused[1].details).toMatchObject({ shareLinkId: linkId, viewerId: actor.viewerId });
  });
});
