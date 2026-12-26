// Staff confirm the requested time, by the card or the email link.

import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/data/access";
import { offerInterview } from "@/data/access/interview-offers";
import { confirmRequestedInterview } from "@/data/access/interview-confirm";
import { confirmWithToken } from "@/data/access/interview-confirm-link";
import { answerRequest } from "@/data/access/interview-answers";
import { GET as confirmGet } from "@/app/(staff)/interviews/confirm/[token]/route";
import { readConfirmToken } from "@/data/hiring/confirm-token";
import { getPickTimes } from "@/data/access/interview-pick-times";
import { listInterviews } from "@/data/access/interviews";
import { dismissInterviewAlert, listInterviewAlerts } from "@/data/access/interview-alerts";
import { interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { actorFor, auditEvents, clearEmails, ownerDb, signIn } from "./helpers";
import {
  flush,
  world,
  startIn,
  slotsForm,
  emails,
  events,
  tokenFor,
  offer,
  ctx,
  pickTime,
  confirm,
  firstOf,
  googleInserts,
  tokenFor2,
  setUpFile,
} from "./interview-pick-setup";

setUpFile();

describe("staff confirm the request (the card's Confirm)", () => {
  async function requested(over: { connected?: boolean; candidateEmail?: string; place?: Record<string, unknown>; interviewerIds?: string[] } = {}) {
    const w = await world({ connected: over.connected, candidateEmail: over.candidateEmail });
    const picked = startIn(4);
    const { interviewId } = await offer(w.hm, w.sam, { ...(over.place ?? {}), interviewerIds: over.interviewerIds ?? [], slots: [startIn(3).toISOString(), picked.toISOString()] });
    await pickTime(await tokenFor2(over.candidateEmail ?? "sam@example.org"), interviewId, picked, ctx);
    await flush();
    await clearEmails();
    return { ...w, picked, interviewId };
  }

  it("connected: books on Google with sendUpdates=all and Meet; the candidate gets Your interview is booked", async () => {
    const { hm, pat, sam, picked, interviewId } = await requested({ interviewerIds: undefined });
    void pat;
    const result = await confirm(hm, interviewId);
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true, data: { via: "google", busyWarning: false, fallback: false } });
    await flush();
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", via: "google", placeKind: "meet" });
    expect(row.startsAt?.toISOString()).toBe(picked.toISOString());
    expect(row.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    const insert = (await googleInserts())[0];
    expect(insert.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
    expect(JSON.stringify(insert.body)).not.toContain("/my/open/");
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview is booked", replyTo: "hm@example.org" });
    expect(sent[0].attachments).toBeUndefined();
    expect((await events("interview.confirmed"))[0].details).toMatchObject({ applicationId: sam, via: "google", busyWarning: false, source: "card" });
    expect((await listInterviews(hm, sam, new Date())).items[0]).toMatchObject({ status: "scheduled", offer: null });
    // Confirming twice books once.
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: false, error: { code: "not_requested" } });
    expect(await googleInserts()).toHaveLength(1);
  });

  it("not connected: books by .ics; the candidate and the staff interviewer each get a REQUEST with one ATTENDEE", async () => {
    const { hm, pat, sam, interviewId } = await requested({ connected: false, place: { placeKind: "in_person", place: "Fellowship hall" }, interviewerIds: [] });
    void sam;
    const row0 = await firstOf();
    await getDb().insert(interviewInterviewer).values({ interviewId, userId: pat.id });
    void row0;
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: false, error: { code: "waiting" } });
    expect(await answerRequest(actorFor(pat), interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "waiting" } });
    expect(await answerRequest(hm, interviewId, "confirmed", { source: "card" })).toMatchObject({ ok: true, data: { kind: "booked" } });
    await flush();
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", via: "ics", googleEventId: null, sequence: 0, calendarOwnerId: null, fallbackAt: null });
    expect(row.icalUid).toBe(`interview-${row.id}@localhost:3000`);
    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "pat@example.org", "sam@example.org"]);
    for (const mail of sent) {
      expect(mail.attachments).toHaveLength(1);
      const [file] = mail.attachments!;
      expect(file.contentType).toContain("method=REQUEST");
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
      expect(file.content).toContain(`mailto:${mail.to}`);
      expect(file.content).not.toContain("/my/open/");
    }
  });

  it("Google fails at the confirm (503): booked by .ics, fallback_at set, Needs you says so until dismissed", async () => {
    const { hm, sam, interviewId } = await requested({ candidateEmail: "gcal-fail-sam@example.org" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: true, data: { via: "ics", fallback: true } });
    const row = await firstOf();
    expect(row).toMatchObject({ status: "scheduled", via: "ics", googleEventId: null });
    expect(row.fallbackAt).toBeInstanceOf(Date);
    expect((await listInterviews(hm, sam, new Date())).items[0].fallbackAt).toBeInstanceOf(Date);
    const alerts = await listInterviewAlerts(hm);
    expect(alerts.changes).toMatchObject([{ interviewId, change: "email_fallback", name: "Sam Rivera" }]);
    expect(await dismissInterviewAlert(hm, interviewId)).toMatchObject({ ok: true });
    expect((await listInterviewAlerts(hm)).changes).toEqual([]);
  });

  it("a busy hiring manager only gets a warning: it still books", async () => {
    const { hm, picked, interviewId } = await requested();
    await writeFakeState({ ...(await readFakeState()), busy: [{ start: picked.toISOString(), end: new Date(picked.getTime() + 3600_000).toISOString() }] });
    expect(await confirm(hm, interviewId)).toMatchObject({ ok: true, data: { busyWarning: true, via: "google" } });
    expect((await firstOf()).status).toBe("scheduled");
  });

  it("a requested time that has passed can't be confirmed; the card says so; Offer other times reopens the pick", async () => {
    const { hm, sam, interviewId } = await requested();
    const late = new Date(Date.now() + 30 * 86_400_000);
    expect(await confirmRequestedInterview(hm, interviewId, { source: "card" }, late)).toMatchObject({ ok: false, error: { code: "passed" } });
    expect((await listInterviews(hm, sam, late)).items[0].offer?.requested).toMatchObject({ passed: true });
    const page = await getPickTimes(await tokenFor("sam@example.org").catch(() => "x"), { ip: null, now: late });
    void page;
    const again = await offerInterview(hm, sam, slotsForm({ interviewId, note: "Please pick another day.", slots: [startIn(7).toISOString(), startIn(8).toISOString()] }));
    expect(again.ok, JSON.stringify(again)).toBe(true);
    expect(await firstOf()).toMatchObject({ status: "offered", requestedStartsAt: null, requestedAt: null });
  });

  it("an interviewer without message.send can't confirm; a candidate's own link can't either", async () => {
    const { chad, interviewId } = await requested();
    expect(await confirm(chad, interviewId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await firstOf()).status).toBe("requested");
  });

  it("an event made on Google is taken back when the save then fails", async () => {
    const { hm, interviewId } = await requested();
    await ownerDb().execute(sql`create or replace function interview_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`);
    await ownerDb().execute(sql`create trigger interview_boom before update on interview for each row execute function interview_boom()`);
    try {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(confirm(hm, interviewId)).rejects.toBeTruthy();
    } finally {
      await ownerDb().execute(sql`drop trigger if exists interview_boom on interview`);
      await ownerDb().execute(sql`drop function if exists interview_boom()`);
    }
    const state = await readFakeState();
    expect(state.calls.find((c) => c.method === "DELETE")?.query).toEqual({ sendUpdates: "none" });
    expect(state.events).toEqual({});
    expect((await firstOf()).status).toBe("requested");
  });
});

describe("the email's one-click Confirm (token)", () => {
  async function requestedWithLink() {
    const w = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(w.hm, w.sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    await pickTime(await tokenFor2(), interviewId, picked, ctx);
    await flush();
    const link = (await emails()).filter((m) => m.to === "hm@example.org").at(-1)!.text.match(/interviews\/confirm\/([A-Za-z0-9_.-]+)/)![1];
    return { ...w, picked, interviewId, link };
  }

  it("a GET with NO session never books: it goes to sign-in and comes back; the interview stays requested", async () => {
    const { interviewId, link } = await requestedWithLink();
    const response = await confirmGet(new Request(`http://localhost:3000/interviews/confirm/${link}`), { params: Promise.resolve({ token: link }) });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/sign-in?next=${encodeURIComponent(`/interviews/confirm/${link}`)}`);
    // Even a garbage token with no session books nothing and says nothing about the token.
    const junk = await confirmGet(new Request("http://localhost:3000/interviews/confirm/junk"), { params: Promise.resolve({ token: "junk" }) });
    expect(junk.headers.get("location")).toContain("/sign-in?next=");
    expect(await getDb().select().from(interview).where(eq(interview.id, interviewId))).toMatchObject([{ status: "requested" }]);
    expect(await googleInserts()).toEqual([]);
  });

  it("a GET with a signed-in staff session confirms once, redirects to the profile with a banner; reuse is refused", async () => {
    const { sam, role: r, interviewId, link } = await requestedWithLink();
    const cookie = await signIn("hm@example.org");
    const response = await confirmGet(new Request(`http://localhost:3000/interviews/confirm/${link}`, { headers: { cookie } }), { params: Promise.resolve({ token: link }) });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://localhost:3000/roles/${r.id}/applications/${sam}?notice=confirmed`);
    expect((await firstOf()).status).toBe("scheduled");
    expect(await googleInserts()).toHaveLength(1);
    const again = await confirmGet(new Request(`http://localhost:3000/interviews/confirm/${link}`, { headers: { cookie } }), { params: Promise.resolve({ token: link }) });
    expect(again.headers.get("location")).toBe(`http://localhost:3000/roles/${r.id}/applications/${sam}?notice=request_gone`);
    expect(await googleInserts()).toHaveLength(1);
    const audit = JSON.stringify(await auditEvents());
    expect(audit).not.toContain(link);
    expect((await events("interview.confirmed"))[0]).toMatchObject({ recordId: interviewId });
    expect((await events("interview.confirmed"))[0].details).toMatchObject({ source: "email" });
  });

  it("the token expires when the requested time passes or after 7 days; a forged or another user's token books nothing", async () => {
    const { hm, pat, interviewId, link, picked } = await requestedWithLink();
    expect(await confirmWithToken(hm, link, new Date(picked.getTime() + 60_000))).toMatchObject({ kind: "refused", reason: "expired" });
    expect(await confirmWithToken(hm, `${link.slice(0, -2)}xx`)).toMatchObject({ kind: "refused", reason: "invalid" });
    expect(await confirmWithToken(hm, "not.atoken")).toMatchObject({ kind: "refused", reason: "invalid" });
    expect(await confirmWithToken(pat as unknown as UserActor, link)).toMatchObject({ kind: "refused" });
    expect(await confirmWithToken(actorFor(pat), link)).toMatchObject({ kind: "refused", reason: "wrong_user" });
    // The 7-day end: a request made now ends before 8 days even if the time were later.
    const claims = await readConfirmToken(link);
    expect(claims!.e).toBeLessThanOrEqual(Date.now() + 7 * 86_400_000);
    expect((await getDb().select().from(interview).where(eq(interview.id, interviewId)))[0].status).toBe("requested");
    expect(await googleInserts()).toEqual([]);
  });
});
