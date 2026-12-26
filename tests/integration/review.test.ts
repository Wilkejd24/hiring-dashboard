import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { POST as openRoute, GET as openGet } from "@/app/r/open/route";
import { DELETE as sessionDelete, POST as sessionPost } from "@/app/(review)/review/[linkId]/session/route";
import { GET as fileRoute } from "@/app/files/[token]/route";
import { isLinkDead, type LinkActor } from "@/data/access";
import { issueDocumentLink, issueReviewDocumentLink, openDocumentLink } from "@/data/access/document-links"; import { removeDocument, uploadDocument } from "@/data/access/documents";
import { declineApplication, recordWithdrawal } from "@/data/access/moves";
import {
  DEAD_LINK_MESSAGE,
  NO_SESSION_MESSAGE,
  THROTTLED_MESSAGE,
  getReviewCandidate,
  getReviewList,
  nameViewer,
  openShareLink,
  pendingLinkAlive,
  reviewCredential,
} from "@/data/access/review";
import { changeRoleStatus } from "@/data/access/roles";
import { createShareLink, revokeShareLink } from "@/data/access/share-links";
import { saveWriteup } from "@/data/access/writeups";
import { verifyFileLink } from "@/data/core/file-link";
import {
  hashLinkToken,
  makeLinkToken,
  pendingCookieName,
  signPendingCookie,
  signViewerCookie,
  toBase64Url,
  verifyPendingCookie,
  verifyViewerCookie,
  viewerCookieName,
} from "@/data/core/review-session";
import { intakeAttempt, shareLinkViewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { clientAddress, ipv6Prefix64 } from "@/data/http/client-address";
import nextConfig from "@/next.config";
import { DEAD_LINK_TEXT, NO_SESSION_TEXT, THROTTLED_TEXT } from "@/app/(review)/dead-link-text";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/** Story 3.3, link holders (E03-REQ-20..36, AD-24..AD-28, T4, T9, T10): `/r/open`, the name step, review reads, file links, throttle. */

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org", phone: "(616) 555-0100" });
  const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
  const lou = await addCandidateOk(hm, role.id, { name: "Lou Park", email: "lou@example.org" });
  const created = await createShareLink(hm, role.id, { label: "Personnel committee", applicationIds: [sam, kim] });
  if (!created.ok) throw new Error("create failed");
  return { hm, role, sam, kim, lou, linkId: created.data.id, token: created.data.token };
}

function openRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${TEST_BASE_URL}/r/open`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: TEST_BASE_URL, "sec-fetch-site": "same-origin", ...headers },
    body: JSON.stringify(body),
  });
}

async function named(token: string, name = "Ruth Elder"): Promise<LinkActor> {
  const opened = await openShareLink(token, null);
  if (opened.kind !== "open") throw new Error("not open");
  const result = await nameViewer({ kind: "pending", linkId: opened.linkId }, name);
  if (!result.ok) throw new Error(result.message);
  return { kind: "link", shareLinkId: opened.linkId, viewerId: result.viewerId };
}

const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);
const misses = () => getDb().select().from(intakeAttempt);

describe("share link holders", () => {
  let store: ReturnType<typeof memoryFileStore>;
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => {
    setFileStoreForTests(null);
    vi.restoreAllMocks();
  });

  it("E03-REQ-26, AD-26: /r/open with a live token: no-store, a 30-minute pending cookie on the link's path, share_link.opened", async () => {
    const { linkId, token, role } = await setup();
    const response = await openRoute(openRequest({ token }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, next: `/review/${linkId}` });
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^${pendingCookieName(linkId)}=rp1\\.${linkId}\\.\\d+\\.[A-Za-z0-9_-]+; Path=/review/${linkId}; Max-Age=1800; HttpOnly; SameSite=Lax$`));
    expect(cookie).not.toContain("Secure"); // http://localhost only (design note)
    expect(cookie).not.toContain(token);
    const value = cookie.split(";")[0].split("=").slice(1).join("=");
    expect(await reviewCredential(linkId, (n) => (n === pendingCookieName(linkId) ? value : undefined))).toEqual({ kind: "pending", linkId });

    const [opened] = await events("share_link.opened");
    expect(opened).toMatchObject({ actorUserId: null, outcome: "allowed", recordId: linkId, details: { actor: "link", shareLinkId: linkId, roleId: role.id } });
    expect(await openGet()).toHaveProperty("status", 404);
  });

  it("T10: a foreign Origin is refused with 403 and nothing is written", async () => {
    const { token } = await setup();
    const before = (await auditEvents()).length;
    const response = await openRoute(openRequest({ token }, { origin: "https://evil.example", "sec-fetch-site": "cross-site", "cf-connecting-ip": "203.0.113.9" }));
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect((await auditEvents()).length).toBe(before);
    expect(await misses()).toHaveLength(0);
  });

  it("E03-REQ-22, AD-28: unknown, revoked and role-ended tokens answer the same 404 and write only a miss row (no audit event)", async () => {
    const { hm, token, linkId } = await setup();
    const before = (await auditEvents()).length;
    const ip = { "cf-connecting-ip": "203.0.113.7" };
    const unknown = await openRoute(openRequest({ token: makeLinkToken() }, ip));
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ ok: false });
    expect(await misses()).toMatchObject([{ kind: "share_link_miss" }]);
    expect((await misses())[0].keyHash).not.toContain("203.0.113.7");
    expect((await openRoute(openRequest({ token: "not a token" }))).status).toBe(404);
    expect((await openRoute(openRequest("garbage"))).status).toBe(404);

    await revokeShareLink(hm, linkId);
    const beforeDead = (await auditEvents()).length;
    for (let i = 0; i < 3; i++) {
      const revoked = await openRoute(openRequest({ token }, ip));
      expect(revoked.status).toBe(404);
      expect(await revoked.json()).toEqual({ ok: false });
    }
    // Role-ended: another link on a role marked Filled.
    const other = await openRole(hm, "Organist");
    const ola = await addCandidateOk(hm, other.id, { name: "Ola" });
    const l2 = await createShareLink(hm, other.id, { label: "C", applicationIds: [ola] });
    if (!l2.ok) throw new Error("x");
    await changeRoleStatus(hm, other.id, { to: "filled", attachmentCount: 0, declineReason: "Filled" });
    const afterSetup = (await auditEvents()).length;
    expect((await openRoute(openRequest({ token: l2.data.token }, ip))).status).toBe(404);
    // Dead tokens write no audit event, only miss rows (1 unknown + 3 revoked + 1 ended).
    expect((await auditEvents()).length).toBe(afterSetup);
    expect((await auditEvents()).slice(beforeDead).filter((e) => e.actorUserId === null)).toEqual([]);
    expect(await misses()).toHaveLength(5);
    expect(await events("share_link.dead")).toEqual([]);
    expect(before).toBeGreaterThan(0);
  });

  it("E03-REQ-33, AD-28: 20 misses from one address pass; the 21st is refused; one share_link.throttled; a live token still opens; 10 minutes later misses pass again", async () => {
    const { token, hm, linkId } = await setup();
    const before = (await auditEvents()).length;
    const t0 = new Date();
    // openShareLink takes the address clientAddress gives: IPv6 already grouped by /64.
    const address = clientAddress(new Headers({ "cf-connecting-ip": "2001:db8:1:2::abcd" }))!;
    for (let i = 0; i < 20; i++) {
      expect(await openShareLink(makeLinkToken(), address, new Date(t0.getTime() + i * 1000))).toEqual({ kind: "dead" });
    }
    // The same /64 counts as the same address.
    const sameNet = clientAddress(new Headers({ "cf-connecting-ip": "2001:db8:1:2:ffff::1" }));
    expect(await openShareLink(makeLinkToken(), sameNet, new Date(t0.getTime() + 21_000))).toEqual({ kind: "throttled" });
    // A live token from the throttled address is looked up first and opens.
    expect((await openShareLink(token, address, new Date(t0.getTime() + 22_000))).kind).toBe("open");
    // Through the route: an unknown token is 429.
    const response = await openRoute(openRequest({ token: makeLinkToken() }, { "cf-connecting-ip": "2001:db8:1:2::9" }));
    expect(response.status).toBe(429);

    const after = (await auditEvents()).slice(before);
    expect(after.map((e) => e.action)).toEqual(["share_link.throttled", "share_link.opened"]);
    expect(after[0]).toMatchObject({ outcome: "refused", actorUserId: null, recordId: null, details: { actor: "link", limit: 20, windowMinutes: 10 } });
    expect(JSON.stringify(after[0])).not.toContain("2001");
    expect((await misses()).filter((m) => m.kind === "share_link_miss")).toHaveLength(20);

    // A revoked token counts as a miss and is refused while throttled too.
    await revokeShareLink(hm, linkId);
    expect(await openShareLink(token, address, new Date(t0.getTime() + 23_000))).toEqual({ kind: "throttled" });
    // Another address is not affected; no header means no throttle.
    expect(await openShareLink(makeLinkToken(), "198.51.100.1")).toEqual({ kind: "dead" });
    expect(await openShareLink(makeLinkToken(), null)).toEqual({ kind: "dead" });
    // Ten minutes after the 20th miss the address's misses pass again.
    expect(await openShareLink(makeLinkToken(), address, new Date(t0.getTime() + 19_000 + 10 * 60_000 + 1))).toEqual({ kind: "dead" });
  });

  it("client address: CF-Connecting-IP only, IPv6 grouped by /64", () => {
    expect(clientAddress(new Headers({ "cf-connecting-ip": " 203.0.113.5 " }))).toBe("203.0.113.5");
    expect(clientAddress(new Headers({ "x-forwarded-for": "203.0.113.5" }))).toBeNull();
    expect(ipv6Prefix64("2001:DB8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ipv6Prefix64("2001:db8::1")).toBe("2001:db8:0:0::/64");
    // IPv4-mapped IPv6 is its IPv4 address, not one shared bucket.
    expect(clientAddress(new Headers({ "cf-connecting-ip": "::ffff:192.0.2.1" }))).toBe("192.0.2.1");
    expect(clientAddress(new Headers({ "cf-connecting-ip": "::FFFF:198.51.100.7" }))).toBe("198.51.100.7");
    expect(clientAddress(new Headers({ "cf-connecting-ip": "::ffff:c000:0202" }))).toBe("192.0.2.2");
    expect(clientAddress(new Headers({ "cf-connecting-ip": "2001:db8:1:2::abcd" }))).toBe("2001:db8:1:2::/64");
    expect(ipv6Prefix64("1::2::3")).toBeNull();
  });

  it("E03-REQ-26, T14, T17: the name step needs a pending or viewer cookie, 1–80 characters; records share_link.named with ids only", async () => {
    const { linkId, hm } = await setup();
    await expect(nameViewer({ kind: "none" }, "Ruth")).rejects.toSatisfy(isLinkDead);
    expect(await nameViewer({ kind: "pending", linkId }, "   ")).toEqual({ ok: false, message: "Enter your name." });
    expect(await nameViewer({ kind: "pending", linkId }, "x".repeat(81))).toMatchObject({ ok: false });
    const result = await nameViewer({ kind: "pending", linkId }, "  Ruth Elder ");
    expect(result.ok).toBe(true);
    const [row] = await getDb().select().from(shareLinkViewer);
    expect(row).toMatchObject({ shareLinkId: linkId, name: "Ruth Elder" });
    const [event] = await events("share_link.named");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: null, recordId: linkId });
    expect(event.details).toEqual({ actor: "link", shareLinkId: linkId, viewerId: row.id });

    await revokeShareLink(hm, linkId);
    await expect(nameViewer({ kind: "pending", linkId }, "Late")).rejects.toSatisfy(isLinkDead);
    expect(await getDb().select().from(shareLinkViewer)).toHaveLength(1);
    expect(await pendingLinkAlive(linkId)).toBe(false);
    const refused = (await events("share_link.named")).filter((e) => e.outcome === "refused");
    expect(refused.length).toBeGreaterThanOrEqual(1);
    expect(refused[0].details).toMatchObject({ actor: "link", shareLinkId: linkId, rule: "link_dead" });
  });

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
    expect(Object.keys(c).sort()).toEqual(["applicationId", "documents", "name", "roleTitle", "writeup"]);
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

  it("AD-26: the session route re-issues a valid viewer cookie for 90 days and clears both cookies on DELETE", async () => {
    const { token, linkId } = await setup();
    const actor = await named(token);
    const value = await signViewerCookie({ linkId, viewerId: actor.viewerId }, new Date(Date.now() - 1000 * 60 * 60 * 24));
    const req = (method: string, cookie: string) =>
      new Request(`${TEST_BASE_URL}/review/${linkId}/session`, { method, headers: { origin: TEST_BASE_URL, cookie } });
    const params = { params: Promise.resolve({ linkId }) };
    const renewed = await sessionPost(req("POST", `${viewerCookieName(linkId)}=${value}`), params);
    expect(renewed.status).toBe(204);
    expect(renewed.headers.get("set-cookie")).toMatch(new RegExp(`^review_${linkId}=rv1\\.${linkId}\\.${actor.viewerId}\\.\\d+\\.[^;]+; Path=/review/${linkId}; Max-Age=7776000; HttpOnly; SameSite=Lax$`));
    expect((await sessionPost(req("POST", `${viewerCookieName(linkId)}=bad`), params)).headers.get("set-cookie")).toBeNull();
    const cleared = await sessionDelete(req("DELETE", ""), params);
    expect(cleared.headers.getSetCookie()).toHaveLength(2);
    for (const c of cleared.headers.getSetCookie()) expect(c).toContain("Max-Age=0");
    expect((await sessionPost(new Request(`${TEST_BASE_URL}/review/${linkId}/session`, { method: "POST", headers: { origin: "https://evil.example" } }), params)).status).toBe(403);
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
