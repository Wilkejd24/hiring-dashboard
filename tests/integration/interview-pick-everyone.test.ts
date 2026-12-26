// A backup time, and several interviewers who must all confirm.

import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { offerInterview } from "@/data/access/interview-offers";
import { confirmRequestedInterview } from "@/data/access/interview-confirm";
import { answerRequest } from "@/data/access/interview-answers";
import { answerWithToken } from "@/data/access/interview-answer-link";
import { listMyInterviewAsks } from "@/data/access/interview-my-asks";
import { replaceInterviewer } from "@/data/access/interview-replace";
import { GET as declineGet } from "@/app/(staff)/interviews/decline/[token]/route";
import { GET as confirmGet } from "@/app/(staff)/interviews/confirm/[token]/route";
import { getPickTimes } from "@/data/access/interview-pick-times";
import { pickTime as pickTwo } from "@/data/access/interview-pick";
import { listInterviews } from "@/data/access/interviews";
import { role, interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, clearEmails, signIn } from "./helpers";
import { flush, world, startIn, slotsForm, emails, events, offer, ctx, confirm, firstOf, googleInserts, tokenFor2, setUpFile } from "./interview-pick-setup";

setUpFile();

describe("primary and backup", () => {
  it("needs a backup when two times are open; the backup is held for this candidate too", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const [first, backup, third] = [startIn(3), startIn(4), startIn(5)];
    const slots = [first, backup, third].map((d) => d.toISOString());
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    const samToken = await tokenFor2();
    expect(await pickTwo(samToken, a.interviewId, first, ctx)).toMatchObject({ status: 409, body: { error: { code: "need_backup" } } });
    expect(await pickTwo(samToken, a.interviewId, first, ctx, first)).toMatchObject({ status: 409, body: { error: { code: "need_backup" } } });
    expect((await pickTwo(samToken, a.interviewId, first, ctx, backup)).status).toBe(200);
    expect((await getDb().select().from(interview).where(eq(interview.id, a.interviewId)))[0].backupStartsAt?.toISOString()).toBe(backup.toISOString());
    const kimToken = await tokenFor2("kim@example.org");
    const page = await getPickTimes(kimToken, ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].days.flatMap((d) => d.starts)).toEqual([third.toISOString()]);
    expect(await pickTwo(kimToken, b.interviewId, backup, ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    // Only one time is left open to Kim: no backup needed.
    expect((await pickTwo(kimToken, b.interviewId, third, ctx)).status).toBe(200);
  });

  it("staff can confirm the backup instead; the backup is then released", async () => {
    const { hm, sam } = await world();
    const [first, backup] = [startIn(3), startIn(4)];
    const { interviewId } = await offer(hm, sam, { slots: [first.toISOString(), backup.toISOString()] });
    expect((await pickTwo(await tokenFor2(), interviewId, first, ctx, backup)).status).toBe(200);
    await flush();
    expect((await confirmRequestedInterview(hm, interviewId, { source: "card", which: "backup" })).ok).toBe(true);
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", backupStartsAt: null });
    expect(row.startsAt?.toISOString()).toBe(backup.toISOString());
  });
});

describe("everyone confirms (story 15.3)", () => {
  async function two() {
    const w = await world();
    const [first, backup] = [startIn(3), startIn(4)];
    const { interviewId } = await offer(w.hm, w.sam, { interviewerIds: [w.pat.id], slots: [first.toISOString(), backup.toISOString()] });
    await pickTwo(await tokenFor2(), interviewId, first, ctx, backup);
    await flush();
    return { ...w, first, backup, interviewId };
  }
  const linkOf = async (to: string, kind: "confirm" | "decline") => (await emails()).filter((m) => m.to === to && m.text.includes(`/interviews/${kind}/`)).at(-1)!.text.match(new RegExp(`/interviews/${kind}/([A-Za-z0-9_.-]+)`))![1];
  const open = (get: typeof confirmGet, path: string, token: string, cookie?: string) =>
    get(new Request(`http://localhost:3000/interviews/${path}/${token}`, cookie ? { headers: { cookie } } : undefined), { params: Promise.resolve({ token }) });

  async function limit(roleId: string, leadId: string) {
    await getDb().update(role).set({ limitedToTeam: true, hiringLeadId: leadId }).where(eq(role.id, roleId));
  }

  it("books only when both have confirmed; an emailed link never acts without a session", async () => {
    const { hm, pat, sam, first, interviewId } = await two();
    for (const to of ["hm@example.org", "pat@example.org"]) {
      for (const [kind, get] of [["confirm", confirmGet], ["decline", declineGet]] as const) {
        expect((await open(get, kind, await linkOf(to, kind))).headers.get("location")).toContain("/sign-in?next=");
      }
    }
    expect(await firstOf()).toMatchObject({ status: "requested", firstDeclinedAt: null });
    expect((await listMyInterviewAsks(actorFor(pat))).map((a) => a.interviewId)).toEqual([interviewId]);
    const patLink = await linkOf("pat@example.org", "confirm");
    const patDecline = await linkOf("pat@example.org", "decline");
    const response = await open(confirmGet, "confirm", patLink, await signIn("pat@example.org"));
    expect(response.headers.get("location")).toContain("notice=answer_waiting");
    expect(await listMyInterviewAsks(actorFor(pat))).toEqual([]);
    expect(await googleInserts()).toEqual([]);
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0].offer?.requested?.group?.map((p) => [p.name, p.answer])).toEqual([["Hana Manager", null], ["Pat Panel", "confirmed"]]);
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: false, error: { code: "waiting" } });
    // A second click on a used link changes nothing.
    expect(await answerWithToken(actorFor(pat), patDecline, "declined")).toMatchObject({ kind: "refused", reason: "answered" });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
    expect((await firstOf()).startsAt?.toISOString()).toBe(first.toISOString());
    expect(await googleInserts()).toHaveLength(1);
  });

  it("limited role: an invited interviewer outside the team confirms by card and books last; someone not on it is refused", async () => {
    const { hm, pat, interviewId, role: limited } = await two();
    await limit(limited.id, hm.userId);
    const outsider = actorFor(await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" }));
    expect(await answerRequest(outsider, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await answerRequest(outsider, interviewId, "declined", { source: "card" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await listMyInterviewAsks(actorFor(pat))).map((a) => a.interviewId)).toEqual([interviewId]);
    await answerRequest(hm, interviewId, "confirmed", { source: "card" });
    expect(await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
  });

  it("limited role: the invited interviewer declines by card", async () => {
    const { hm, pat, interviewId, role: limited } = await two();
    await limit(limited.id, hm.userId);
    expect(await answerRequest(actorFor(pat), interviewId, "declined", { source: "card" })).toMatchObject({ ok: true, data: { kind: "backup" } });
  });

  it("limited role: the invited interviewer's emailed Confirm and Doesn't work links work, and the last Confirm books", async () => {
    const { hm, interviewId, role: limited } = await two();
    await limit(limited.id, hm.userId);
    const declineLink = await linkOf("pat@example.org", "decline");
    const declined = await open(declineGet, "decline", declineLink, await signIn("pat@example.org"));
    expect(declined.headers.get("location")).toContain("notice=answer_backup");
    await flush();
    await answerRequest(hm, interviewId, "confirmed", { source: "card" });
    const confirmLink = await linkOf("pat@example.org", "confirm");
    const confirmed = await open(confirmGet, "confirm", confirmLink, await signIn("pat@example.org"));
    expect(confirmed.headers.get("location")).toContain("notice=confirmed");
    expect((await firstOf()).status).toBe("scheduled");
    expect(await googleInserts()).toHaveLength(1);
  });

  it("the calendar's owner sees the request in Needs you even when not listed as an interviewer", async () => {
    const { hm, pat, hmId, interviewId, role: limited } = await two();
    const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
    await getDb().insert(interviewInterviewer).values({ interviewId, userId: lee.id });
    await getDb().delete(interviewInterviewer).where(and(eq(interviewInterviewer.interviewId, interviewId), eq(interviewInterviewer.userId, hmId)));
    expect((await listMyInterviewAsks(hm)).map((a) => a.interviewId)).toEqual([interviewId]);
    // Not when the role is limited and they aren't on its team.
    await limit(limited.id, pat.id);
    expect(await listMyInterviewAsks(hm)).toEqual([]);
  });

  it("two answers at the same moment book once", async () => {
    const { hm, pat, interviewId } = await two();
    const results = await Promise.all([answerRequest(hm, interviewId, "confirmed", { source: "card" }), answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" })]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect((await firstOf()).status).toBe("scheduled");
    expect(await googleInserts()).toHaveLength(1);
    expect(await events("interview.confirmed")).toHaveLength(1);
  });

  it("one Doesn't work asks everyone about the backup; a second asks the candidate to pick again", async () => {
    const { hm, pat, first, backup, interviewId } = await two();
    const oldHmLink = await linkOf("hm@example.org", "confirm");
    await clearEmails();
    expect(await answerRequest(actorFor(pat), interviewId, "declined", { source: "card" })).toMatchObject({ ok: true, data: { kind: "backup" } });
    await flush();
    let row = await firstOf();
    expect(row).toMatchObject({ status: "requested", backupStartsAt: null });
    expect(row.requestedStartsAt?.toISOString()).toBe(backup.toISOString());
    expect(row.declinedStarts?.map((d) => d.toISOString())).toEqual([first.toISOString()]);
    expect((await emails()).map((m) => m.to).sort()).toEqual(["hm@example.org", "pat@example.org"]);
    expect(await answerWithToken(hm, oldHmLink, "confirmed")).toMatchObject({ kind: "refused", reason: "gone" });

    await clearEmails();
    expect(await answerRequest(hm, interviewId, "declined", { source: "card" })).toMatchObject({ ok: true, data: { kind: "reopened" } });
    await flush();
    row = await firstOf();
    expect(row).toMatchObject({ status: "offered", requestedStartsAt: null, requestedAt: null, offerMode: "open" });
    const sent = await emails();
    expect(sent.map((m) => [m.to, m.subject])).toEqual([["sam@example.org", "Please pick another interview time"]]);
    const page = await getPickTimes(await tokenFor2(), ctx);
    if (page.state !== "ok") throw new Error("no page");
    const starts = page.offers[0].days.flatMap((d) => d.starts);
    expect(starts.length).toBeGreaterThan(0);
    expect(starts).not.toContain(first.toISOString());
    expect(starts).not.toContain(backup.toISOString());
    // Offering times again starts clean: a time that didn't work before can be hand-picked.
    expect((await offerInterview(hm, (await firstOf()).applicationId, slotsForm({ interviewId, slots: [first.toISOString(), backup.toISOString()] }))).ok).toBe(true);
    expect(await firstOf()).toMatchObject({ declinedStarts: null, firstDeclinedAt: null });
  });

  it("a changed request voids earlier answers and links", async () => {
    const { hm, pat, first, backup, interviewId } = await two();
    const oldHmLink = await linkOf("hm@example.org", "confirm");
    await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" });
    expect((await pickTwo(await tokenFor2(), interviewId, backup, ctx, first)).status).toBe(200);
    await flush();
    expect(await answerWithToken(hm, oldHmLink, "confirmed")).toMatchObject({ kind: "refused", reason: "gone" });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "waiting" } });
    expect(await googleInserts()).toEqual([]);
  });

  it("a scheduler answers for someone or replaces them (audited); an interviewer can't", async () => {
    const { hm, hmId, pat, sam, interviewId } = await two();
    expect(await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card", forUserId: hmId })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const lee = await addUser({ email: "lee@example.org", name: "Lee Panel", appRole: "interviewer" });
    expect(await replaceInterviewer(actorFor(pat), interviewId, pat.id, lee.id)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await replaceInterviewer(hm, interviewId, hmId, lee.id)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    await clearEmails();
    expect((await replaceInterviewer(hm, interviewId, pat.id, lee.id)).ok).toBe(true);
    await flush();
    expect((await emails()).map((m) => m.to)).toEqual(["lee@example.org"]);
    expect((await events("interview.interviewer_replaced")).at(-1)!.details).toMatchObject({ applicationId: sam, fromUserId: pat.id, toUserId: lee.id });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card", forUserId: lee.id })).toMatchObject({ ok: true, data: { kind: "waiting" } });
    expect((await events("interview.time_answered")).at(-1)!.details).toMatchObject({ answer: "confirmed", onBehalf: true });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
  });
});
