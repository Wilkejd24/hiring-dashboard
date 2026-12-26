// Cancelling an interview, and interviewers who lost access.

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cancelInterview, changeInterview, listInterviews } from "@/data/access/interviews";
import { user } from "@/data/core/schema";
import { interviewInterviewer } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { flush, world, startIn, emails, events, firstInterview, booked, changeForm, setUpFile } from "./interviews-change-setup";

setUpFile();

describe("cancel (E14-REQ-21)", () => {
  it("Google: DELETE with sendUpdates=all; Cancelled with who, when and the note; the candidate's email has the date and the note", async () => {
    const w = await world();
    const row = await booked(w);
    const result = await cancelInterview(w.hm, row.id, "We found another time to talk.");
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    const del = (await readFakeState()).calls.find((c) => c.method === "DELETE")!;
    expect(del.query).toEqual({ sendUpdates: "all" });
    expect(del.path).toContain(row.googleEventId!);
    const after = await firstInterview();
    expect(after).toMatchObject({ status: "cancelled", cancelledBy: w.hmId, cancelNote: "We found another time to talk." });
    expect(after.cancelledAt).toBeTruthy();
    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toMatch(/^Your interview on .+ is cancelled$/);
    expect(sent[0].text).toContain("We found another time to talk.");
    expect(sent[0].attachments).toBeUndefined();
    const [event] = await events("interview.cancelled");
    expect(event.details).toMatchObject({ via: "google", emailed: true, googleDeleted: true });
    expect(JSON.stringify(event.details)).not.toMatch(/@|another time/);
    const view = await listInterviews(w.hm, w.sam, new Date());
    expect(view.items[0].status).toBe("cancelled");
  });

  it("an event already deleted in Google (404) still cancels", async () => {
    const w = await world();
    const row = await booked(w);
    const state = await readFakeState();
    delete state.events[row.googleEventId!];
    await writeFakeState(state);
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
    expect((await firstInterview()).status).toBe("cancelled");
  });

  it("a note over 1,000 characters is refused and nothing changes", async () => {
    const w = await world();
    const row = await booked(w);
    const result = await cancelInterview(w.hm, row.id, "x".repeat(1001));
    expect(result.ok).toBe(false);
    expect((await firstInterview()).status).toBe("scheduled");
  });

  it("`.ics`: everyone gets METHOD:CANCEL with STATUS:CANCELLED, the raised SEQUENCE and one ATTENDEE", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [w.pat.id], mode: "ics" });
    expect((await cancelInterview(w.hm, row.id, "Our needs changed.")).ok).toBe(true);
    await flush();
    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "pat@example.org", "sam@example.org"]);
    for (const mail of sent) {
      const file = mail.attachments![0];
      expect(file.contentType).toBe("text/calendar; method=CANCEL; charset=UTF-8");
      expect(file.content).toContain("METHOD:CANCEL");
      expect(file.content).toContain("STATUS:CANCELLED");
      expect(file.content).toContain("SEQUENCE:1");
      expect(file.content).toContain(`UID:${row.icalUid}`);
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
    }
    expect(sent.find((s) => s.to === "sam@example.org")!.text).toContain("Our needs changed.");
  });
});

describe("an interviewer who has since lost candidate.view (story 19.1)", () => {
  const demote = (id: string) => getDb().update(user).set({ appRole: "staff" }).where(eq(user.id, id));

  it("booked by .ics: a change and a cancel email the others, not them", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { interviewerIds: [w.pat.id, w.lee.id], mode: "email", placeKind: "video", place: "https://meet.example.org/x" });
    await demote(w.pat.id);
    const moved = await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id, w.lee.id], { startsAt: startIn(4), notify: true }));
    expect(moved.ok, JSON.stringify(moved)).toBe(true);
    await flush();
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
    await flush();
    const to = (await emails()).map((m) => m.to);
    expect(to).toContain("lee@example.org");
    expect(to).not.toContain("pat@example.org");
    // They stay on it: only the email stops.
    expect((await getDb().select().from(interviewInterviewer)).map((r) => r.userId)).toContain(w.pat.id);
  });

  it("on Google: they are taken off the event without an email before it is cancelled", async () => {
    const w = await world();
    const row = await booked(w, { interviewerIds: [w.pat.id, w.lee.id] });
    await demote(w.pat.id);
    expect((await cancelInterview(w.hm, row.id, "")).ok).toBe(true);
    await flush();
    const writes = (await readFakeState()).calls.filter((c) => c.method === "PATCH" || c.method === "DELETE");
    expect(writes.map((c) => [c.method, c.query.sendUpdates])).toEqual([["PATCH", "none"], ["DELETE", "all"]]);
    expect(JSON.stringify(writes[0])).not.toContain("pat@example.org");
    expect(JSON.stringify(writes[0])).toContain("lee@example.org");
  });
});
