// Changing a Google interview, and who may.

import { describe, expect, it } from "vitest";
import { bookInterview, cancelInterview, changeInterview, listInterviews } from "@/data/access/interviews";
import { listContacts } from "@/data/access/messages";
import { application, calendarConnection, interview, interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { addUser } from "./helpers";
import { flush, world, startIn, form, emails, events, firstInterview, booked, changeForm, hourLater, patchCall, setUpFile } from "./interviews-change-setup";

setUpFile();

describe("change, Google path (E14-REQ-20)", () => {
  it("moves the event with sendUpdates=all and emails the candidate \"has moved\" with a Was: line", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id] });
    const result = await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id], { startsAt: hourLater(row) }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const patch = (await patchCall())!;
    expect(patch.query).toEqual({ conferenceDataVersion: "1", sendUpdates: "all" });
    expect(patch.path).toContain(row.googleEventId!);
    const body = patch.body as { start: string; end: string; attendees: { email: string }[] };
    expect(body.start).toBe(hourLater(row));
    expect(body.end).toBe(new Date(row.startsAt!.getTime() + 2 * 3_600_000).toISOString());
    expect(body.attendees.map((a) => a.email).sort()).toEqual(["pat@example.org", "sam@example.org"]);
    const after = await firstInterview();
    expect(after.startsAt!.toISOString()).toBe(hourLater(row));
    expect(after.sequence).toBe(1);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Your interview has moved" });
    expect(sent[0].text).toMatch(/\nWas: .+\n/);
    expect(sent[0].attachments).toBeUndefined();
    // INV-5: a Sent `interview` message counts as contact.
    expect((await listContacts(w.hm, w.sam, new Date())).lastContact?.noContact).toBe(false);
  });

  it("removing an interviewer sends the full attendee list without them; the app emails them nothing", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id, w.lee.id] });
    const result = await changeInterview(w.hm, row.id, changeForm(row, [w.lee.id]));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const body = (await patchCall())!.body as { attendees: { email: string }[] };
    expect(body.attendees.map((a) => a.email).sort()).toEqual(["lee@example.org", "sam@example.org"]);
    const people = await getDb().select().from(interviewInterviewer);
    expect(people.map((p) => p.userId).sort()).toEqual([w.lee.id, row.calendarOwnerId!].sort());
    const sent = await emails();
    expect(sent.map((s) => s.to)).toEqual(["sam@example.org"]);
    expect(sent[0].subject).toBe("Your interview details changed");
  });

  it("In person to Meet asks for a Meet link and stores it; Meet to phone clears it", async () => {
    const w = await world();
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall" });
    expect(row.meetUrl).toBeNull();
    expect((await changeInterview(w.hm, row.id, changeForm(row, [], { placeKind: "meet", place: "" }))).ok).toBe(true);
    const body = (await patchCall())!.body as { conferenceData: { createRequest: { requestId: string } } };
    expect(body.conferenceData.createRequest.requestId).toMatch(/^[0-9a-f]{32}-1$/);
    const withMeet = await firstInterview();
    expect(withMeet.meetUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(withMeet.place).toBeNull();
    expect((await changeInterview(w.hm, row.id, changeForm(withMeet, [], { placeKind: "phone", place: "(630) 555-0100" }))).ok).toBe(true);
    const cleared = await firstInterview();
    expect(cleared.meetUrl).toBeNull();
    const calls = (await readFakeState()).calls.filter((c) => c.method === "PATCH");
    expect((calls[1].body as { conferenceData: unknown }).conferenceData).toBeNull();
  });

  it("a quiet title change: saved, no email, sendUpdates=none; a loud note change tells everyone", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id] });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id], { title: "Short call" }))).ok).toBe(true);
    await flush();
    expect((await patchCall())!.query.sendUpdates).toBe("none");
    expect(await emails()).toHaveLength(0);
    expect((await firstInterview()).title).toBe("Short call");

    const next = await firstInterview();
    expect((await changeInterview(w.hm, row.id, changeForm(next, [w.pat.id], { note: "Park in the back lot.", notify: true }))).ok).toBe(true);
    await flush();
    const calls = (await readFakeState()).calls.filter((c) => c.method === "PATCH");
    expect(calls[1].query.sendUpdates).toBe("all");
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Your interview details changed");
    expect(sent[0].text).toContain("Park in the back lot.");
  });

  it("Google failing saves nothing and says it didn't respond; an expired grant says reconnect", async () => {
    const w = await world();
    const bad = await addUser({ email: "gcal-fail@example.org", name: "Fail Panel", appRole: "interviewer" });
    const row = await booked(w);
    const failed = await changeInterview(w.hm, row.id, changeForm(row, [bad.id], { startsAt: hourLater(row) }));
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.code).toBe("google_unavailable");
    const after = await firstInterview();
    expect(after.startsAt!.toISOString()).toBe(row.startsAt!.toISOString());
    expect(after.sequence).toBe(0);
    expect((await getDb().select().from(interviewInterviewer))).toHaveLength(1);
    await flush();
    expect(await emails()).toHaveLength(0);

    const state = await readFakeState();
    state.revoked = true;
    await writeFakeState(state);
    const revoked = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(revoked.ok).toBe(false);
    if (!revoked.ok) expect(revoked.error.code).toBe("google_reconnect");
    expect((await firstInterview()).startsAt!.toISOString()).toBe(row.startsAt!.toISOString());
  });

  it("audits ids, field names and counts only", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id] });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row), note: "Secret note text" }))).ok).toBe(true);
    const [event] = await events("interview.changed");
    expect(event.details).toMatchObject({ via: "google", changed: ["time", "interviewers", "note"], added: 0, removed: 1, emailed: true });
    expect(JSON.stringify(event.details)).not.toMatch(/@|Secret|Sam|Hana/);
  });
});

describe("who and when (E14-REQ-20, 22, 24)", () => {
  it("only users who can send messages get actions; an interviewer is refused and it is recorded", async () => {
    const w = await world();
    const row = await booked(w);
    expect((await listInterviews(w.hm, w.sam, new Date())).canManage).toBe(true);
    expect((await listInterviews(w.chad, w.sam, new Date())).canManage).toBe(false);
    const refused = await changeInterview(w.chad, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe("forbidden");
    expect((await cancelInterview(w.chad, row.id, "")).ok).toBe(false);
    expect((await firstInterview()).status).toBe("scheduled");
  });

  it("Reconnect needed: Change and Cancel are refused on a Google interview and the card says so; an `.ics` interview still changes", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(calendarConnection).set({ status: "reconnect_needed", reconnectNeededAt: new Date() });
    const change = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    const cancel = await cancelInterview(w.hm, row.id, "");
    for (const r of [change, cancel]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("google_reconnect");
    }
    expect((await firstInterview()).status).toBe("scheduled");
    const view = await listInterviews(w.hm, w.sam, new Date());
    expect(view.reconnectNeeded).toBe(true);
    const ics = await bookInterview(w.hm, w.sam, form({ mode: "ics", placeKind: "in_person", place: "Hall", startsAt: startIn(6) }));
    expect(ics.ok, JSON.stringify(ics)).toBe(true);
    const [icsRow] = (await getDb().select().from(interview)).filter((r) => r.via === "ics");
    expect((await changeInterview(w.hm, icsRow.id, changeForm(icsRow, [], { note: "ok" }))).ok).toBe(true);
  });

  it("a disconnected calendar: Change is refused, Cancel works in the app only and says to delete the event in Google", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().delete(calendarConnection);
    const change = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(change.ok).toBe(false);
    if (!change.ok) expect(change.error.code).toBe("google_disconnected");
    const cancel = await cancelInterview(w.hm, row.id, "Sorry about this.");
    expect(cancel.ok, JSON.stringify(cancel)).toBe(true);
    if (cancel.ok) expect(cancel.data).toMatchObject({ googleAlsoNeeded: true, googleDeleted: false, emailed: true });
    await flush();
    expect((await readFakeState()).calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].attachments).toBeUndefined();
    expect((await firstInterview()).status).toBe("cancelled");
  });

  it("an outcome on the application never cancels the interview; Change is closed but Cancel works", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "other", decidedAt: new Date() });
    expect((await firstInterview()).status).toBe("scheduled");
    const view = await listInterviews(w.hm, w.sam, new Date());
    expect(view.hasOutcome).toBe(true);
    expect(view.items[0]).toMatchObject({ status: "scheduled", started: false });
    const change = await changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: hourLater(row) }));
    expect(change.ok).toBe(false);
    if (!change.ok) expect(change.error.code).toBe("closed");
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
  });

  it("an interview that has ended can't be changed or cancelled", async () => {
    const w = await world();
    const row = await booked(w);
    await getDb().update(interview).set({ startsAt: new Date(Date.now() - 2 * 3_600_000) });
    const gone = await changeInterview(w.hm, row.id, changeForm({ ...row, startsAt: new Date(Date.now() - 2 * 3_600_000) }, []));
    expect(gone.ok).toBe(false);
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(false);
  });
});
