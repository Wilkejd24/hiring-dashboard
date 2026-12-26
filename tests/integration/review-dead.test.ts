// Dead links, forged cookies and what is recorded.

import { describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { POST as openRoute } from "@/app/r/open/route";
import { GET as fileRoute } from "@/app/files/[token]/route";
import { isLinkDead } from "@/data/access";
import { issueDocumentLink, issueReviewDocumentLink, openDocumentLink } from "@/data/access/document-links";
import { uploadDocument } from "@/data/access/documents";
import { DEAD_LINK_MESSAGE, NO_SESSION_MESSAGE, THROTTLED_MESSAGE, getReviewCandidate, getReviewList, nameViewer, openShareLink, reviewCredential } from "@/data/access/review";
import { changeRoleStatus } from "@/data/access/roles";
import { createShareLink, revokeShareLink } from "@/data/access/share-links";
import { verifyFileLink } from "@/data/core/file-link";
import { hashLinkToken, signPendingCookie, signViewerCookie, toBase64Url, verifyPendingCookie, verifyViewerCookie, viewerCookieName } from "@/data/core/review-session";
import { shareLinkViewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import nextConfig from "@/next.config";
import { DEAD_LINK_TEXT, NO_SESSION_TEXT, THROTTLED_TEXT } from "@/app/(review)/dead-link-text";
import { auditEvents } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { PDF, setup, openRequest, named, events, misses, suiteHooks } from "./review-setup";

describe("share link holders", () => {
  suiteHooks();

  it("E03-REQ-20..22, INV-2: after a revoke every review read is dead with a link_dead refusal, and an issued file link shows the dead text", async () => {
    const { hm, token, sam, linkId } = await setup();
    const doc = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    if (!doc.ok) throw new Error("upload");
    const actor = await named(token);
    const link = await issueReviewDocumentLink(actor, doc.data.documentId, "inline");
    if (!link.ok) throw new Error("x");
    await revokeShareLink(hm, linkId);

    await expect(getReviewList(actor)).rejects.toSatisfy(isLinkDead);
    await expect(getReviewCandidate(actor, sam)).rejects.toSatisfy(isLinkDead);
    await expect(issueReviewDocumentLink(actor, doc.data.documentId, "inline")).rejects.toSatisfy(isLinkDead);
    const response = await fileRoute(new Request(`${TEST_BASE_URL}${link.data.url}`), { params: Promise.resolve({ token: link.data.url.slice(7) }) });
    expect(response.status).toBe(410);
    expect(await response.text()).toBe(DEAD_LINK_MESSAGE);
    expect(DEAD_LINK_TEXT).toBe(DEAD_LINK_MESSAGE);

    const deadRefusals = (await auditEvents()).filter((e) => e.outcome === "refused" && (e.details as { rule?: string }).rule === "link_dead");
    expect(deadRefusals.map((e) => e.action).sort()).toEqual(["document.previewed", "document.previewed", "review.candidate_viewed", "review.viewed"]);
    for (const e of deadRefusals) expect(e.details).toMatchObject({ actor: "link", shareLinkId: linkId, viewerId: actor.viewerId });
  });

  it("T9: forged, wrong-type, other-link and expired cookies prove nothing; a viewer from another link is dead", async () => {
    const { hm, token, linkId, role, sam } = await setup();
    const actor = await named(token);
    const now = new Date();
    const good = await signViewerCookie({ linkId, viewerId: actor.viewerId }, now);
    expect(await verifyViewerCookie(good, linkId, now)).toMatchObject({ viewerId: actor.viewerId });

    const forged = good.slice(0, good.lastIndexOf(".") + 1) + toBase64Url(new Uint8Array(32));
    expect(await verifyViewerCookie(forged, linkId, now)).toBeNull();
    const pending = await signPendingCookie({ linkId }, now);
    expect(await verifyViewerCookie(pending, linkId, now)).toBeNull();
    expect(await verifyPendingCookie(good, linkId, now)).toBe(false);
    expect(await verifyViewerCookie(good, uuidv7(), now)).toBeNull();
    expect(await verifyViewerCookie(good, linkId, new Date(now.getTime() + 91 * 24 * 3600 * 1000))).toBeNull();
    expect(await verifyPendingCookie(pending, linkId, new Date(now.getTime() + 31 * 60 * 1000))).toBe(false);
    // A tampered body (another viewer id) fails the signature.
    expect(await verifyViewerCookie(good.replace(actor.viewerId, uuidv7()), linkId, now)).toBeNull();
    const cred = await reviewCredential(linkId, (n) => (n === viewerCookieName(linkId) ? forged : undefined));
    expect(cred).toEqual({ kind: "none" });

    // A valid viewer of link B used on link A: the gate finds no such viewer on A (dead).
    const other = await createShareLink(hm, role.id, { label: "B", applicationIds: [sam] });
    if (!other.ok) throw new Error("x");
    const b = await named(other.data.token);
    await expect(getReviewList({ kind: "link", shareLinkId: linkId, viewerId: b.viewerId })).rejects.toSatisfy(isLinkDead);
  });

  it("AD-27: a file token with both u and l/v, or neither, is refused; a staff link still works", async () => {
    const { hm, sam } = await setup();
    const doc = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    if (!doc.ok) throw new Error("upload");
    const now = new Date();
    const enc = new TextEncoder();
    const signRaw = async (claims: Record<string, unknown>) => {
      const key = await crypto.subtle.importKey("raw", enc.encode(process.env.FILE_LINK_SECRET!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const payload = toBase64Url(enc.encode(JSON.stringify(claims)));
      return `${payload}.${toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload))))}`;
    };
    const exp = Math.floor(now.getTime() / 1000) + 300;
    const base = { d: doc.data.documentId, disp: "inline", exp };
    expect(await verifyFileLink(await signRaw({ ...base, u: hm.userId, l: uuidv7(), v: uuidv7() }), now)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyFileLink(await signRaw(base), now)).toEqual({ ok: false, reason: "invalid" });
    expect(await verifyFileLink(await signRaw({ ...base, l: uuidv7() }), now)).toEqual({ ok: false, reason: "invalid" });
    expect((await verifyFileLink(await signRaw({ ...base, u: hm.userId }), now)).ok).toBe(true);
    const staff = await issueDocumentLink(hm, doc.data.documentId, "inline");
    if (!staff.ok) throw new Error("x");
    expect(await openDocumentLink(staff.data.url.slice(7))).toMatchObject({ ok: true });
  });

  it("E03-REQ-36, T4, T15: a full open records link and viewer ids; no token, hash, label or name in audit or console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    const { hm, token, sam, linkId } = await setup();
    const doc = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    if (!doc.ok) throw new Error("upload");
    const response = await openRoute(openRequest({ token }, { "cf-connecting-ip": "203.0.113.50" }));
    expect(response.status).toBe(200);
    const actor = await named(token, "Ruth Elder");
    await getReviewList(actor);
    await getReviewCandidate(actor, sam);
    await issueReviewDocumentLink(actor, doc.data.documentId, "inline");
    await revokeShareLink(hm, linkId);
    await getReviewList(actor).catch(() => undefined);

    const all = await auditEvents();
    const auditText = JSON.stringify(all);
    const hashHex = Buffer.from(await hashLinkToken(token)).toString("hex");
    const hashB64 = Buffer.from(await hashLinkToken(token)).toString("base64");
    for (const secret of [token, hashHex, hashB64, "Personnel committee", "Ruth Elder", "203.0.113.50"]) expect(auditText).not.toContain(secret);
    const consoleText = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    for (const secret of [token, hashHex, hashB64, "Personnel committee", "Ruth Elder", "203.0.113.50"]) expect(consoleText).not.toContain(secret);
    const linkEvents = all.filter((e) => (e.details as { actor?: string }).actor === "link");
    expect(linkEvents.map((e) => e.action)).toEqual(
      expect.arrayContaining(["share_link.opened", "share_link.named", "review.viewed", "review.candidate_viewed", "document.previewed"]),
    );
    for (const e of linkEvents) {
      expect(e.actorUserId).toBeNull();
      expect((e.details as { shareLinkId?: string }).shareLinkId).toBe(linkId);
    }
  });

  it("name step: a valid viewer cookie keeps its viewer; 10 names per address per link an hour; a NUL character is refused", async () => {
    const { hm, role, sam, token, linkId } = await setup();
    const actor = await named(token);
    const again = await nameViewer({ kind: "viewer", actor }, "Ruth Again", "203.0.113.20");
    expect(again).toEqual({ ok: true, viewerId: actor.viewerId });
    expect(await getDb().select().from(shareLinkViewer)).toHaveLength(1);
    expect(await events("share_link.named")).toHaveLength(1);
    expect(await nameViewer({ kind: "pending", linkId }, "Ru\u0000th")).toEqual({ ok: false, message: "Remove the unusual character from your name." });

    const t0 = new Date();
    const pending = { kind: "pending" as const, linkId };
    for (let i = 0; i < 10; i++) expect((await nameViewer(pending, `Name ${i}`, "203.0.113.20", t0)).ok).toBe(true);
    expect(await nameViewer(pending, "Eleventh", "203.0.113.20", t0)).toEqual({ ok: false, message: "Too many names from this network. Try again later." });
    expect(await getDb().select().from(shareLinkViewer)).toHaveLength(11);
    expect(await events("share_link.named")).toHaveLength(11);
    // Another address, no address, another link, or an hour later: not limited.
    expect((await nameViewer(pending, "Real member", "198.51.100.4", t0)).ok).toBe(true);
    expect((await nameViewer(pending, "Local", null, t0)).ok).toBe(true);
    const other = await createShareLink(hm, role.id, { label: "B", applicationIds: [sam] });
    if (!other.ok) throw new Error("x");
    expect((await nameViewer({ kind: "pending", linkId: other.data.id }, "Same net", "203.0.113.20", t0)).ok).toBe(true);
    expect((await nameViewer(pending, "Later", "203.0.113.20", new Date(t0.getTime() + 60 * 60 * 1000 + 1))).ok).toBe(true);
    // The existing viewer still gets in from the limited address.
    expect(await nameViewer({ kind: "viewer", actor }, "Ruth", "203.0.113.20", t0)).toEqual({ ok: true, viewerId: actor.viewerId });
    const keys = (await misses()).filter((m) => m.kind === "share_link_name").map((m) => m.keyHash);
    expect(keys.join()).not.toContain("203.0.113.20");
  });

  it("AD-28: share_link.opened is recorded at most 10 times an hour per address and link; past that the person still gets in", async () => {
    const { token, linkId } = await setup();
    const t0 = new Date();
    for (let i = 0; i < 12; i++) expect(await openShareLink(token, "203.0.113.30", t0)).toEqual({ kind: "open", linkId });
    expect(await events("share_link.opened")).toHaveLength(10);
    expect(await openShareLink(token, "198.51.100.30", t0)).toEqual({ kind: "open", linkId });
    expect(await openShareLink(token, null, t0)).toEqual({ kind: "open", linkId });
    expect(await events("share_link.opened")).toHaveLength(12);
    expect(await openShareLink(token, "203.0.113.30", new Date(t0.getTime() + 60 * 60 * 1000 + 1))).toEqual({ kind: "open", linkId });
    expect(await events("share_link.opened")).toHaveLength(13);
    expect((await misses()).filter((m) => m.kind === "share_link_open")).toHaveLength(12);
  });

  it("E03-REQ-20, INV-2: after the role is Filled an issued file link shows the dead text and a cookie holder's page records link_dead", async () => {
    const { hm, token, sam, role, linkId } = await setup();
    const doc = await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF });
    if (!doc.ok) throw new Error("upload");
    const actor = await named(token);
    const link = await issueReviewDocumentLink(actor, doc.data.documentId, "attachment");
    if (!link.ok) throw new Error("x");
    expect(await changeRoleStatus(hm, role.id, { to: "filled", attachmentCount: 0, declineReason: "Filled" })).toMatchObject({ ok: true });
    const response = await fileRoute(new Request(`${TEST_BASE_URL}${link.data.url}`), { params: Promise.resolve({ token: link.data.url.slice(7) }) });
    expect(response.status).toBe(410);
    expect(await response.text()).toBe(DEAD_LINK_MESSAGE);
    await expect(getReviewList(actor)).rejects.toSatisfy(isLinkDead);
    const dead = (await auditEvents()).filter((e) => e.outcome === "refused" && (e.details as { rule?: string }).rule === "link_dead");
    expect(dead.map((e) => e.action).sort()).toEqual(["document.downloaded", "review.viewed"]);
    for (const e of dead) expect(e.details).toMatchObject({ actor: "link", shareLinkId: linkId, viewerId: actor.viewerId });
  });

  it("no valid cookie: the page text says to open the emailed link again (kept equal to the access layer's)", () => {
    expect(NO_SESSION_TEXT).toBe(NO_SESSION_MESSAGE);
    expect(THROTTLED_TEXT).toBe(THROTTLED_MESSAGE);
  });

  it("E03-REQ-31, INV-3: review pages and /r carry robots noindex, nofollow; all paths get X-Robots-Tag and no-referrer", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    expect(all.headers).toEqual(expect.arrayContaining([{ key: "Referrer-Policy", value: "no-referrer" }]));
    // E12-REQ-10: noindex has its own rule; it covers /r and /review (only the job pages are excepted).
    const noindex = rules.find((r) => r.source.startsWith("/:path((?!") && r.headers.some((h) => h.key === "X-Robots-Tag"))!;
    const covers = (path: string) => new RegExp(`^/${noindex.source.slice("/:path(".length, -1)}$`).test(path);
    expect(covers("/r/abc") && covers("/review/abc") && !covers("/jobs/abc")).toBe(true);
    const robots = { index: false, follow: false };
    expect((await import("@/app/(review)/layout")).metadata.robots).toEqual(robots);
    expect((await import("@/app/(review)/review/[linkId]/page")).metadata.robots).toEqual(robots);
    expect((await import("@/app/(review)/review/[linkId]/[applicationId]/page")).metadata.robots).toEqual(robots);
    expect((await import("@/app/r/page")).metadata.robots).toEqual(robots);
    expect((await import("@/app/(review)/review/[linkId]/page")).dynamic).toBe("force-dynamic");
    expect((await import("@/app/(review)/review/[linkId]/[applicationId]/page")).dynamic).toBe("force-dynamic");
  });
});
