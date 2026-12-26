// No time works, Needs you, cancelling the offer and the scheduling link.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { UserActor } from "@/data/access";
import { cancelOffer } from "@/data/access/interview-offer-withdraw";
import { copySchedulingLink } from "@/data/access/interview-scheduling-link";
import { offerInterview } from "@/data/access/interview-offers";
import { getPickTimes } from "@/data/access/interview-pick-times";
import { noneWork } from "@/data/access/interview-none-work";
import { listInterviews } from "@/data/access/interviews";
import { application, interview, interviewSlot } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { readFakeState } from "@/data/platform/google-calendar/fake-state";
import { needsReasons, auditEvents, clearEmails } from "./helpers";
import { flush, world, startIn, slotsForm, emails, events, tokenFor, offer, ctx, tokenFor2, setUpFile } from "./interview-pick-setup";

setUpFile();

describe("none of these work (E14-REQ-44)", () => {
  it("sets none_work_at and the note and keeps the interview Offered; refuses a 501 character note", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    const token = await tokenFor2();
    expect(await noneWork(token, interviewId, "x".repeat(501), ctx)).toMatchObject({ status: 400 });
    expect(await noneWork(token, interviewId, "Weekdays after 5 work best.", ctx)).toMatchObject({ status: 200 });
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", noneWorkNote: "Weekdays after 5 work best." });
    expect(row.noneWorkAt).toBeInstanceOf(Date);
    const [event] = await events("interview.none_work");
    expect(event.details).toMatchObject({ interviewId, hasNote: true });
    expect(JSON.stringify(event.details)).not.toContain("Weekdays");
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0].offer).toMatchObject({ noneWorkNote: "Weekdays after 5 work best.", mode: "slots" });
  });
});

describe("Needs you and the card (E14-REQ-45)", () => {
  async function flagsAt(hm: UserActor, now: Date) {
    return (await needsReasons(hm, now)).map((r) => `${r.applicationId}:${r.key}`);
  }

  it("Time not picked: offered Friday 09:00 Central is not flagged the next Tuesday morning, flagged Wednesday", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const friday = new Date("2027-01-08T15:00:00Z");
    await getDb().update(interview).set({ offeredAt: friday });
    expect(await flagsAt(hm, new Date("2027-01-12T15:00:00Z"))).not.toContain(`${sam}:time_not_picked`);
    expect(await flagsAt(hm, new Date("2027-01-13T15:00:00Z"))).toContain(`${sam}:time_not_picked`);
    expect((await needsReasons(hm, new Date("2027-01-13T15:00:00Z"))).find((r) => r.applicationId === sam && r.key === "time_not_picked")).toMatchObject({ label: "Time not picked", action: "profile" });
  });

  it("Times don't work: a none-work answer shows that chip (not Time not picked); picking clears both", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    const token = await tokenFor2();
    await noneWork(token, interviewId, "", ctx);
    await getDb().update(interview).set({ offeredAt: new Date("2027-01-08T15:00:00Z") });
    const flags = await flagsAt(hm, new Date("2027-02-01T15:00:00Z"));
    expect(flags).toContain(`${sam}:times_dont_work`);
    expect(flags).not.toContain(`${sam}:time_not_picked`);
    expect((await needsReasons(hm, new Date("2027-02-01T15:00:00Z"))).find((r) => r.applicationId === sam && r.key === "times_dont_work")).toMatchObject({ label: "Times don't work", action: "profile" });
  });

  it("an offer to an application with an outcome is not flagged", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    await getDb().update(interview).set({ offeredAt: new Date("2027-01-08T15:00:00Z") });
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "No fit", decidedAt: new Date() }).where(eq(application.id, sam));
    expect((await flagsAt(hm, new Date("2027-02-01T15:00:00Z"))).filter((f) => f.startsWith(sam))).not.toContain(`${sam}:time_not_picked`);
  });

  it("Offer new times: the old slots are replaced, the flags cleared and the candidate emailed again", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    await noneWork(await tokenFor2(), interviewId, "Nothing works", ctx);
    await clearEmails();
    const again = await offerInterview(hm, sam, slotsForm({ interviewId, slots: [startIn(7).toISOString(), startIn(8).toISOString()] }));
    expect(again.ok, JSON.stringify(again)).toBe(true);
    await flush();
    const rows = await getDb().select().from(interview);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: interviewId, status: "offered", noneWorkAt: null, noneWorkNote: null });
    expect(await getDb().select().from(interviewSlot)).toHaveLength(2);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Pick a time for your interview");
    expect(await offerInterview(hm, sam, slotsForm({ interviewId: "0193a000-0000-7000-8000-00000000dead" }))).toMatchObject({ ok: false, error: { code: "not_offered" } });
  });

  it("the card reports all hand-picked times passed", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    const view = await listInterviews(hm, sam, new Date(Date.now() + 30 * 86_400_000));
    expect(view.items[0].offer).toMatchObject({ allPassed: true });
    expect((await listInterviews(hm, sam, new Date())).items[0].offer).toMatchObject({ allPassed: false });
  });
});

describe("cancel offered times (E14-REQ-46)", () => {
  it("emails only the candidate 'withdrawn' with the note; no .ics; no Google call; the cancel columns are set", async () => {
    const { hm, sam } = await world();
    const { interviewId } = await offer(hm, sam);
    await clearEmails();
    const before = (await readFakeState()).calls.length;
    const result = await cancelOffer(hm, interviewId, "We filled the slot. Sorry.");
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "cancelled", cancelNote: "We filled the slot. Sorry." });
    expect(row.cancelledAt).toBeInstanceOf(Date);
    expect(row.cancelledBy).toBeTruthy();
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview times are withdrawn" });
    expect(sent[0].text).toContain("We filled the slot. Sorry.");
    expect(sent[0].attachments).toBeUndefined();
    expect((await readFakeState()).calls.length).toBe(before);
    // Once withdrawn the candidate sees nothing to pick, and a pick is refused.
    expect((await getPickTimes(await tokenFor("sam@example.org").catch(() => "x"), ctx)).state).not.toBe("ok");
    expect(await cancelOffer(hm, interviewId, "")).toMatchObject({ ok: false, error: { code: "not_offered" } });
    expect((await events("interview.offer_cancelled"))[0].details).toEqual({ applicationId: sam, hasNote: true });
  });
});

describe("the scheduling link (copy)", () => {
  it("makes a personal /my link of the existing kind that opens the candidate's offer; stored hashed; audited without the token", async () => {
    const { hm, sam, chad } = await world();
    const { interviewId } = await offer(hm, sam);
    expect(await copySchedulingLink(chad, interviewId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const result = await copySchedulingLink(hm, interviewId);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    expect(result.data.url).toMatch(/^http:\/\/localhost:3000\/my\/open\/[A-Za-z0-9_-]+$/);
    const token = result.data.url.split("/").pop()!;
    const page = await getPickTimes(token, ctx);
    expect(page.state).toBe("ok");
    const audit = JSON.stringify(await auditEvents());
    expect(audit).not.toContain(token);
    expect((await events("interview.link_copied")).filter((e) => e.outcome === "allowed")[0].details).toEqual({ applicationId: sam });
    expect((await events("applicant_link.issued")).at(-1)!.details).toMatchObject({ reason: "interview_copy" });
    // The copy path makes no email.
    expect(await emails()).toHaveLength(1);
  });
});
