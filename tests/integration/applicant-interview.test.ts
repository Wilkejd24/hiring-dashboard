// Your interview on the applicant's page, and its calendar file.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as icsRoute } from "@/app/(apply)/my/interview/[interviewId]/ics/route";
import { getApplicantPage } from "@/data/access/applicant";
import { issueLinkTx } from "@/data/hiring/applicant-links";
import { application, interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";
import { open } from "./applicant-page-setup";

describe("story 14.4: Your interview on /my (E14-REQ-33, INV-8, INV-9)", () => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const NOW = new Date();

  beforeEach(async () => {
    await resetDatabase();
  });

  async function twoApplications() {
    const hmRow = await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" });
    const pat = await addUser({ email: "pat@example.org", name: "Pat Q Panel", appRole: "interviewer" });
    const hm = actorFor(hmRow);
    const role = await openRole(hm, "Organist");
    const a = await addCandidateOk(hm, role.id, { name: "Ada Applicant", email: "ada.applicant@example.org" });
    const b = await addCandidateOk(hm, role.id, { name: "Ben Applicant", email: "ben.applicant@example.org" });
    const tokenOf = async (applicationId: string) => (await getDb().transaction((tx) => issueLinkTx(tx, applicationId, new Date())))!.token;
    return { hmId: hmRow.id, patId: pat.id, a, b, tokenA: await tokenOf(a), tokenB: await tokenOf(b) };
  }

  async function addInterview(applicationId: string, scheduledBy: string, interviewers: string[], over: Record<string, unknown> = {}) {
    const id = uuidv7();
    await ownerDb().insert(interview).values({
      id, applicationId, title: "Phone screen", status: "scheduled", startsAt: new Date(NOW.getTime() + DAY), lengthMinutes: 45, placeKind: "meet",
      meetUrl: "https://meet.google.com/abc-defg-hij", note: "Bring a sample set list.", via: "google", icalUid: `${id}@google.com`, sequence: 3, scheduledBy, ...over,
    } as typeof interview.$inferInsert);
    if (interviewers.length > 0) await ownerDb().insert(interviewInterviewer).values(interviewers.map((userId) => ({ interviewId: id, userId })));
    return id;
  }

  async function icsGet(interviewId: string, token: string | undefined) {
    return icsRoute(new Request(`${TEST_BASE_URL}/my/interview/${interviewId}/ics`, { headers: { cookie: token ? `hd_applicant=${token}` : "", "cf-connecting-ip": "203.0.113.9" } }), {
      params: Promise.resolve({ interviewId }),
    });
  }

  it("shows a Scheduled interview with first names, note and times; an ended one and another's are left out; no address anywhere", async () => {
    const { hmId, patId, a, b, tokenA } = await twoApplications();
    const mine = await addInterview(a, hmId, [hmId, patId]);
    await addInterview(a, hmId, [hmId], { startsAt: new Date(NOW.getTime() - 3 * HOUR), title: "Over" });
    await addInterview(b, hmId, [hmId], { title: "Ben's" });
    // Another application's cancelled interview must not leak in either (INV-8).
    await addInterview(b, hmId, [hmId], { title: "Ben's cancelled", status: "cancelled", cancelledAt: NOW });
    const page = await getApplicantPage(tokenA, { ip: null, now: NOW });
    if (page.state !== "ok") throw new Error("expected ok");
    expect(page.view.interviews).toHaveLength(1);
    expect(page.view.interviews[0]).toMatchObject({ id: mine, title: "Phone screen", status: "scheduled", lengthMinutes: 45, placeKind: "meet", meetUrl: "https://meet.google.com/abc-defg-hij", note: "Bring a sample set list." });
    expect(page.view.interviews[0].interviewers).toEqual(["Hana", "Pat"]);
    expect(JSON.stringify(page.view.interviews)).not.toMatch(/@example|@google/);
    expect(JSON.stringify(page.view.interviews)).not.toContain("google.com\"");
  });

  it("a cancelled interview shows for 7 days, then goes", async () => {
    const { hmId, a, tokenA } = await twoApplications();
    await addInterview(a, hmId, [hmId], { status: "cancelled", cancelledAt: new Date(NOW.getTime() - 3 * DAY), title: "Recent" });
    await addInterview(a, hmId, [hmId], { status: "cancelled", cancelledAt: new Date(NOW.getTime() - 8 * DAY), title: "Stale", startsAt: new Date(NOW.getTime() + 2 * DAY) });
    const page = await getApplicantPage(tokenA, { ip: null, now: NOW });
    if (page.state !== "ok") throw new Error("expected ok");
    expect(page.view.interviews.map((i) => [i.title, i.status])).toEqual([["Recent", "cancelled"]]);
  });

  it(".ics: PUBLISH with the interview's UID and SEQUENCE, no ATTENDEE; both `google` and `ics` interviews; audited once an hour with ids", async () => {
    const { hmId, a, tokenA } = await twoApplications();
    const viaGoogle = await addInterview(a, hmId, [hmId]);
    const viaIcs = await addInterview(a, hmId, [hmId], { via: "ics", icalUid: "own-uid-1@church.example", googleEventId: null, placeKind: "in_person", place: "Room 4, 12 Main St" });
    const g = await icsGet(viaGoogle, tokenA);
    expect(g.status).toBe(200);
    expect(g.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(g.headers.get("content-disposition")).toBe('attachment; filename="interview.ics"');
    expect(g.headers.get("cache-control")).toBe("private, no-store");
    const text = await g.text();
    expect(text).toContain("METHOD:PUBLISH");
    expect(text).toContain(`UID:${viaGoogle}@google.com`);
    expect(text).toContain("SEQUENCE:3");
    expect(text).not.toContain("ATTENDEE");
    expect(text).not.toContain("example.org");
    const own = await (await icsGet(viaIcs, tokenA)).text();
    expect(own).toContain("UID:own-uid-1@church.example");
    expect(own).toContain("LOCATION:Room 4\\, 12 Main St");
    await icsGet(viaIcs, tokenA);
    const events = (await auditEvents()).filter((e) => e.action === "interview.ics_downloaded");
    expect(events).toHaveLength(1);
    expect(events[0].details).toMatchObject({ applicationId: a });
    expect(nonIdDetails(events[0].details as Record<string, unknown>, new Set(["applicant"]))).toEqual([]);
  });

  it("a decided application shows no interview and serves no .ics", async () => {
    const { hmId, a, tokenA } = await twoApplications();
    const id = await addInterview(a, hmId, [hmId]);
    await ownerDb().update(application).set({ outcome: "declined", outcomeReason: "x", decidedAt: NOW }).where(eq(application.id, a));
    const page = await getApplicantPage(tokenA, { ip: null, now: NOW });
    if (page.state !== "ok") throw new Error("expected ok");
    expect(page.view.interviews).toEqual([]);
    expect((await icsGet(id, tokenA)).status).toBe(404);
  });

  it(".ics: another application's interview, a cancelled one and an unknown id are 404; a dead link and no cookie are 403", async () => {
    const { hmId, a, b, tokenA, tokenB } = await twoApplications();
    const theirs = await addInterview(b, hmId, [hmId]);
    const cancelled = await addInterview(a, hmId, [hmId], { status: "cancelled", cancelledAt: NOW });
    expect((await icsGet(theirs, tokenA)).status).toBe(404);
    expect((await icsGet(cancelled, tokenA)).status).toBe(404);
    expect((await icsGet("not-a-uuid", tokenA)).status).toBe(404);
    expect((await icsGet(uuidv7(), tokenA)).status).toBe(404);
    expect((await icsGet(theirs, tokenB)).status).toBe(200);
    expect((await icsGet(theirs, "Z".repeat(43))).status).toBe(403);
    expect((await icsGet(theirs, undefined)).status).toBe(403);
    // An ended link: a newer one for the application replaces it when opened.
    const newer = (await getDb().transaction((tx) => issueLinkTx(tx, b, new Date(Date.now() + 1000))))!.token;
    expect((await open(newer)).status).toBe(303);
    expect((await icsGet(theirs, tokenB)).status).toBe(403);
  });
});
