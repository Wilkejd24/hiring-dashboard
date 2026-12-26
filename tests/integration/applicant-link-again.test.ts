// Asking for the link again, and applying again.

import { describe, expect, it, vi } from "vitest";
import { GET as linkAgainGet } from "@/app/(apply)/my/link-again/route";
import { getApplicantPage, LINK_AGAIN_CONFIRMATION, requestLinkAgain } from "@/data/access/applicant";
import { INTAKE_CONFIRMATION } from "@/data/access/public";
import { message } from "@/data/comms/schema";
import { applicantLink } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { addCandidateOk, auditEvents, clearEmails, nonIdDetails, openRole, readEmails } from "./helpers";
import { SAM, ENUMS, apply, linkAgainPost, open, runTasks, tokensTo, setup, freshToken, decide, suiteHooks } from "./applicant-page-setup";

describe("story 4.2: the applicant's own page", () => {
  suiteHooks();

  it("E04-REQ-19: link again sends one new link per live application, ends the old ones, stores '[personal link]', and answers an unknown email the same", async () => {
    const { hm } = await setup();
    const other = await openRole(hm, "Organist");
    const otherApp = await addCandidateOk(hm, other.id, { name: "Sam Q", email: SAM.email.toUpperCase() });
    const old = await freshToken();

    await clearEmails();
    const known = await linkAgainPost({ email: ` ${SAM.email} `, website: "" });
    const unknown = await linkAgainPost({ email: "nobody@example.org", website: "" });
    expect(known).toEqual({ status: 200, body: { ok: true, message: LINK_AGAIN_CONFIRMATION }, cacheControl: "private, no-store" });
    expect(unknown).toEqual(known);
    await runTasks();
    const emails = await readEmails();
    expect(emails.map((e) => e.to.toLowerCase())).toEqual([SAM.email, SAM.email]);
    const roles = emails.map((e) => (e.text.includes("Organist") ? "Organist" : "Youth Pastor")).sort();
    expect(roles).toEqual(["Organist", "Youth Pastor"]);
    const tokens = await tokensTo(SAM.email);
    expect(tokens).toHaveLength(2);
    for (const t of tokens) expect((await open(t)).location).toBe("/my");
    for (const t of old ? [old] : []) expect((await open(t)).location).toBe("/my/expired");

    // Each token opens its own application only.
    const titles = [];
    for (const t of tokens) {
      const page = await getApplicantPage(t, { ip: null });
      if (page.state === "ok") titles.push(page.view.roleTitle);
    }
    expect(titles.sort()).toEqual(["Organist", "Youth Pastor"]);

    const stored = (await getDb().select().from(message)).filter((m) => m.kind !== "acknowledgment");
    expect(stored.length).toBeGreaterThanOrEqual(3);
    for (const m of stored) {
      expect(m.kind).toBe("applicant_link");
      expect(m.redacted).toBe(true);
      expect(m.body).toContain("/my/open/[personal link]");
    }
    expect(stored.some((m) => m.applicationId === otherApp)).toBe(true);

    const events = await auditEvents();
    expect(events.filter((e) => e.action === "applicant_link.requested").map((e) => e.details.applicationCount)).toEqual([2, 2, 0]);
    expect(events.filter((e) => e.action === "applicant_link.issued").map((e) => e.details.reason)).toEqual(["acknowledgment", "link_again", "link_again", "link_again", "link_again"]);
    for (const e of events.filter((ev) => ev.action.startsWith("applicant_") || ev.action.startsWith("message."))) expect(nonIdDetails(e.details, ENUMS), e.action).toEqual([]);
  });

  it("E04-REQ-19: the 4th request for one email in an hour and the 11th from one address send nothing and answer the same", async () => {
    await setup();
    for (let i = 0; i < 3; i++) await freshToken();
    expect(await tokensTo(SAM.email)).toHaveLength(3);
    await clearEmails();
    expect(await linkAgainPost({ email: SAM.email, website: "" }, { "cf-connecting-ip": "198.51.100.1" })).toMatchObject({ status: 200, body: { message: LINK_AGAIN_CONFIRMATION } });
    await runTasks();
    expect(await readEmails()).toEqual([]);

    // 7 more from 203.0.113.7 (10 in all), then the 11th is refused.
    for (let i = 0; i < 7; i++) expect((await linkAgainPost({ email: `someone${i}@example.org`, website: "" })).status).toBe(200);
    expect(await linkAgainPost({ email: "someone-else@example.org", website: "" })).toMatchObject({ status: 200, body: { message: LINK_AGAIN_CONFIRMATION } });
    // A honeypot answers the same and sends nothing.
    expect(await linkAgainPost({ email: SAM.email, website: "http://spam.example" }, { "cf-connecting-ip": "198.51.100.2" })).toMatchObject({ status: 200 });
    await runTasks();
    expect(await readEmails()).toEqual([]);
    const reasons = (await auditEvents()).filter((e) => e.action === "applicant_link.request_refused").map((e) => e.details.reason);
    expect(reasons).toEqual(["rate_email", "rate_ip", "honeypot"]);
  });

  it("link again: a bad address is 400, a cross-site POST 403, a GET 404; nothing sent", async () => {
    await setup();
    expect((await linkAgainPost({ email: "not an email", website: "" })).status).toBe(400);
    expect((await linkAgainPost({ email: SAM.email, website: "" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await linkAgainGet()).status).toBe(404);
    expect((await linkAgainPost({ email: SAM.email, website: "" }, { "content-length": "" })).status).toBe(411);
    expect((await linkAgainPost({ email: SAM.email, website: "" }, { "content-length": "abc" })).status).toBe(411);
    expect((await linkAgainPost({ email: `${"é".repeat(2100)}@example.org`, website: "" }, { "content-length": "100" })).status).toBe(413);
    await runTasks();
    expect(await readEmails()).toEqual([]);
  });

  it("without BETTER_AUTH_URL link again answers a known email like an unknown one and sends nothing", async () => {
    await setup();
    vi.stubEnv("BETTER_AUTH_URL", "");
    const known = await requestLinkAgain({ email: SAM.email, honeypot: "", ip: null });
    const unknown = await requestLinkAgain({ email: "nobody@example.org", honeypot: "", ip: null });
    expect(known).toEqual(unknown);
    expect(known.status).toBe(200);
    await runTasks();
    expect(await readEmails()).toEqual([]);
    expect(await getDb().select().from(applicantLink)).toHaveLength(1); // the acknowledgment's own
  });

  it("E04-REQ-10: a repeat application answers the same and gets the acknowledgment again with a fresh link (story 4.5) that opens the page", async () => {
    const { role, applicationId } = await setup();
    expect(await apply(role.id, {}, "198.51.100.3")).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    const [token] = await tokensTo(SAM.email);
    expect(token).toBeTruthy();
    expect((await open(token)).location).toBe("/my");
    const stored = await getDb().select().from(message);
    expect(stored.map((m) => m.kind)).toEqual(["acknowledgment", "acknowledgment"]);
    expect(stored[1]).toMatchObject({ applicationId, status: "sent", redacted: true });
    const issued = (await auditEvents()).filter((e) => e.action === "applicant_link.issued");
    expect(issued.map((e) => [e.details.reason, e.details.applicationId])).toEqual([
      ["acknowledgment", applicationId],
      ["acknowledgment", applicationId],
    ]);
  });

  it("E04-REQ-10: a repeat application declined 31 days ago answers the same and emails nothing", async () => {
    const { role, applicationId } = await setup();
    await decide(applicationId, 31);
    expect(await apply(role.id, {}, "198.51.100.3")).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    expect(await readEmails()).toEqual([]);
    // Only the first application's acknowledgment and its link.
    expect(await getDb().select().from(message)).toHaveLength(1);
    expect(await getDb().select().from(applicantLink)).toHaveLength(1);
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "application.apply_repeated")).toHaveLength(1);
    expect(events.filter((e) => e.action === "applicant_link.issued").map((e) => e.details.reason)).toEqual(["acknowledgment"]);
  });
});
