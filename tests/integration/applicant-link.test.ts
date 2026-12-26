// Opening a personal link, and when one stops working.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { GET as forgetRoute } from "@/app/(apply)/my/forget/route";
import { getApplicantPage, LINK_EMAIL_SUBJECT, LINK_PERSONAL_NOTE } from "@/data/access/applicant";
import { acknowledgeTx } from "@/data/access/acknowledgment";
import { endOlderLinksTx, issueLinkTx, linkState } from "@/data/hiring/applicant-links";
import { applicantLink } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { auditEvents, clearEmails, readEmails } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { SAM, RESUME_NAME, DAY, open, issuedTokens, tokensTo, setup, freshToken, decide, suiteHooks } from "./applicant-page-setup";

describe("story 4.2: the applicant's own page", () => {
  suiteHooks();

  it("E04-REQ-17, 21: a working link sets the path-scoped cookie, redirects to /my, and the page shows that application's role, date and own documents", async () => {
    const { applicationId } = await setup();
    const token = await freshToken();
    const [email] = await readEmails();
    expect(email.subject).toBe(LINK_EMAIL_SUBJECT);
    expect(email.text).toContain("Youth Pastor");
    expect(email.text).toContain(`${TEST_BASE_URL}/my/open/${token}`);
    expect(email.text).toContain(LINK_PERSONAL_NOTE);

    const opened = await open(token);
    expect(opened.status).toBe(303);
    expect(opened.location).toBe("/my");
    expect(opened.cacheControl).toBe("private, no-store");
    expect(opened.cookie).toBe(`hd_applicant=${token}; HttpOnly; SameSite=Lax; Path=/my; Max-Age=2592000`);
    // Secure when the app's configured URL is https, whatever the request's own scheme.
    vi.stubEnv("BETTER_AUTH_URL", "https://hiring.example.org");
    expect((await open(token)).cookie).toBe(`hd_applicant=${token}; HttpOnly; Secure; SameSite=Lax; Path=/my; Max-Age=2592000`);
    vi.unstubAllEnvs();

    const page = await getApplicantPage(token, { ip: "203.0.113.7" });
    expect(page.state).toBe("ok");
    if (page.state !== "ok") return;
    expect(Object.keys(page.view).sort()).toEqual(["applicationId", "closed", "documents", "interviews", "roleTitle", "steps", "submittedAt", "welcome"]);
    expect(page.view).toMatchObject({ roleTitle: "Youth Pastor", closed: false, documents: [{ name: RESUME_NAME }] });

    const [link] = await getDb().select().from(applicantLink);
    const viewed = (await auditEvents()).filter((e) => e.action === "applicant_page.viewed");
    expect(viewed).toHaveLength(1);
    expect(viewed[0]).toMatchObject({
      actorUserId: null,
      outcome: "allowed",
      recordId: applicationId,
      details: { applicationId, linkId: link.id, documentCount: 1, closed: false, stepCount: 0, actor: "applicant" },
    });
    // Opened twice within the hour: recorded once.
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.opened")).toHaveLength(1);
    // The token itself is never stored: only its hash.
    expect(link.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(link.tokenHash).not.toBe(token);

    // No cookie at all: nothing to show and nothing recorded.
    expect(await getApplicantPage(undefined, { ip: null })).toEqual({ state: "none" });
  });

  it("E04-REQ-18: link again does not end the old link; opening the new one does (rule replaced), with no cookie, to /my/expired", async () => {
    await setup();
    const first = await freshToken();
    const second = await freshToken();
    expect(second).not.toBe(first);
    // Asking again (anyone who knows the email can) cuts nobody off.
    expect(await getApplicantPage(first, { ip: null })).toMatchObject({ state: "ok" });
    // Opening the newest link ends the links issued before it.
    expect((await open(second)).location).toBe("/my");
    const refused = await open(first);
    expect(refused).toMatchObject({ status: 303, location: "/my/expired", cookie: null });
    expect(await getApplicantPage(first, { ip: null })).toEqual({ state: "refused", rule: "replaced" });
    expect((await open(second)).location).toBe("/my");
    const rules = (await auditEvents()).filter((e) => e.action === "applicant_link.refused").map((e) => [e.outcome, e.details.rule, e.details.actor]);
    expect(rules).toEqual([
      ["refused", "replaced", "applicant"],
      ["refused", "replaced", "applicant"],
    ]);
    const opened = (await auditEvents()).filter((e) => e.action === "applicant_link.opened").map((e) => e.details.endedLinkCount);
    expect(opened).toEqual([2]); // the acknowledgment's link and the first; the second open of the same link within the hour is not recorded again
  });

  it("GET /my/forget removes the cookie and goes to /my/expired", async () => {
    const response = await forgetRoute();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/my/expired");
    expect(response.headers.get("set-cookie")).toBe("hd_applicant=; HttpOnly; SameSite=Lax; Path=/my; Max-Age=0");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("two /my loads within the hour record one applicant_page.viewed", async () => {
    await setup();
    const token = await freshToken();
    expect((await getApplicantPage(token, { ip: null })).state).toBe("ok");
    expect((await getApplicantPage(token, { ip: null })).state).toBe("ok");
    expect((await auditEvents()).filter((e) => e.action === "applicant_page.viewed")).toHaveLength(1);
    // An hour later it is recorded again.
    expect((await getApplicantPage(token, { ip: null, now: new Date(Date.now() + 61 * 60 * 1000) })).state).toBe("ok");
    expect((await auditEvents()).filter((e) => e.action === "applicant_page.viewed")).toHaveLength(2);
  });

  it("21 refused opens from one address write 20 refused rows; another address is still recorded", async () => {
    await setup();
    for (let i = 0; i < 21; i++) expect((await open("B".repeat(43), "198.51.100.20")).location).toBe("/my/expired");
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused")).toHaveLength(20);
    expect((await open("B".repeat(43), "198.51.100.21")).location).toBe("/my/expired");
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused")).toHaveLength(21);
  });

  it("E04-REQ-18: declined 31 days ago the link is refused (expired); at 29 days it still works and the page says closed", async () => {
    const { applicationId } = await setup();
    const token = await freshToken();
    await decide(applicationId, 29);
    const page = await getApplicantPage(token, { ip: null });
    expect(page).toMatchObject({ state: "ok", view: { closed: true } });
    await decide(applicationId, 31);
    expect(await open(token)).toMatchObject({ location: "/my/expired", cookie: null });
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused").map((e) => e.details.rule)).toEqual(["expired"]);
    // An expired application gets no new link from "link again".
    await clearEmails();
    await freshToken();
    expect(await readEmails()).toEqual([]);
  });

  it("linkState: 30 days after the decision is the last day the link works", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const decided = (days: number) => ({ replacedAt: null, outcome: "declined" as const, decidedAt: new Date(now.getTime() - days * DAY) });
    expect(linkState(null, now)).toBe("unknown");
    expect(linkState({ replacedAt: now, outcome: null, decidedAt: null }, now)).toBe("replaced");
    expect(linkState({ replacedAt: null, outcome: null, decidedAt: null }, now)).toBe("ok");
    expect(linkState(decided(30), now)).toBe("ok");
    expect(linkState({ ...decided(30), decidedAt: new Date(now.getTime() - 30 * DAY - 1) }, now)).toBe("expired");
  });

  it("E04-REQ-18: a random or malformed token is refused (unknown)", async () => {
    await setup();
    for (const token of ["A".repeat(43), "not-a-token", "%00"]) {
      expect(await open(token)).toMatchObject({ status: 303, location: "/my/expired", cookie: null });
    }
    const refused = (await auditEvents()).filter((e) => e.action === "applicant_link.refused");
    expect(refused.map((e) => [e.details.rule, e.recordId])).toEqual([
      ["unknown", null],
      ["unknown", null],
      ["unknown", null],
    ]);
  });

  it("E04-REQ-18: opening an older link ends no newer one; opening the newest ends the older (rule replaced)", async () => {
    await setup();
    const l1 = await freshToken();
    const l2 = await freshToken();
    // L1 (older) opens and L2 (newer) still opens afterwards.
    expect((await open(l1)).location).toBe("/my");
    expect((await open(l2)).location).toBe("/my");
    // Opening L2 ended L1.
    expect((await open(l1)).location).toBe("/my/expired");
    expect(await getApplicantPage(l1, { ip: null })).toEqual({ state: "refused", rule: "replaced" });
    expect(await getApplicantPage(l2, { ip: null })).toMatchObject({ state: "ok" });
    const opened = (await auditEvents()).filter((e) => e.action === "applicant_link.opened").map((e) => e.details.endedLinkCount);
    // L1 ended only the acknowledgment's link (older); L2 ended L1.
    expect(opened).toEqual([1, 1]);
  });

  it("E04-REQ-18: a forwarded old link opened after the applicant used the newest is refused; the newest still works", async () => {
    await setup();
    const old = await freshToken();
    const newest = await freshToken();
    expect((await open(newest)).location).toBe("/my");
    // Someone else opens the forwarded older link.
    expect((await open(old, "198.51.100.77")).location).toBe("/my/expired");
    expect((await open(newest)).location).toBe("/my");
    expect(await getApplicantPage(newest, { ip: null })).toMatchObject({ state: "ok" });
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.refused").map((e) => e.details.rule)).toEqual(["replaced"]);
  });

  it("E04-REQ-18: a link emailed later is stamped when it is issued, not at its request's start: opening it ends a link issued meanwhile", async () => {
    const { applicationId } = await setup();
    // The request (an intake whose upload took a minute) started before L1 was issued.
    const requestStart = new Date(Date.now() - 60_000);
    const l1 = await getDb().transaction((tx) => issueLinkTx(tx, applicationId, new Date()));
    issuedTokens.push(l1!.token);
    const queued = await getDb().transaction((tx) => acknowledgeTx(tx, applicationId, requestStart));
    expect(queued).not.toBeNull();
    await queued!.send();
    const l2 = (await tokensTo(SAM.email)).at(-1)!;
    const rows = await getDb().select().from(applicantLink).where(eq(applicantLink.applicationId, applicationId));
    const l2Row = rows.find((r) => r.id !== l1!.linkId && r.createdAt.getTime() >= requestStart.getTime() + 60_000 - 1000);
    expect(l2Row).toBeTruthy();
    expect((await open(l2)).location).toBe("/my");
    expect((await open(l1!.token)).location).toBe("/my/expired");
    expect(await getApplicantPage(l1!.token, { ip: null })).toEqual({ state: "refused", rule: "replaced" });
  });

  it("endOlderLinksTx: links issued in the same instant are ordered by id; only the earlier ones end", async () => {
    const { applicationId } = await setup();
    const at = new Date();
    const [a, b, c] = await getDb().transaction(async (tx) => [await issueLinkTx(tx, applicationId, at), await issueLinkTx(tx, applicationId, at), await issueLinkTx(tx, applicationId, at)]);
    expect(await getDb().transaction((tx) => endOlderLinksTx(tx, applicationId, b!.linkId, at))).toBe(2); // the acknowledgment's link and a
    const rows = await getDb().select().from(applicantLink).where(eq(applicantLink.applicationId, applicationId));
    const ended = new Map(rows.map((r) => [r.id, r.replacedAt !== null]));
    expect([ended.get(a!.linkId), ended.get(b!.linkId), ended.get(c!.linkId)]).toEqual([true, false, false]);
  });
});
