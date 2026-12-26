// Opening a share link, its limits and its session.

import { describe, expect, it } from "vitest";
import { POST as openRoute, GET as openGet } from "@/app/r/open/route";
import { DELETE as sessionDelete, POST as sessionPost } from "@/app/(review)/review/[linkId]/session/route";
import { isLinkDead } from "@/data/access";
import { nameViewer, openShareLink, pendingLinkAlive, reviewCredential } from "@/data/access/review";
import { changeRoleStatus } from "@/data/access/roles";
import { createShareLink, revokeShareLink } from "@/data/access/share-links";
import { makeLinkToken, pendingCookieName, signViewerCookie, viewerCookieName } from "@/data/core/review-session";
import { shareLinkViewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { clientAddress, ipv6Prefix64 } from "@/data/http/client-address";
import { addCandidateOk, auditEvents, openRole } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { setup, openRequest, named, events, misses, suiteHooks } from "./review-setup";

describe("share link holders", () => {
  suiteHooks();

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
});
