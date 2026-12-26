// Changing an interview booked by calendar file.

import { describe, expect, it } from "vitest";
import { changeInterview } from "@/data/access/interviews";
import { flush, world, emails, firstInterview, booked, changeForm, hourLater, setUpFile } from "./interviews-change-setup";

setUpFile();

describe("change, `.ics` path (E14-REQ-20)", () => {
  it("a move raises SEQUENCE to 1; the candidate and each staff interviewer get a REQUEST with the same UID", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [w.pat.id], mode: "ics" });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [w.pat.id], { startsAt: hourLater(row) }))).ok).toBe(true);
    await flush();
    expect((await firstInterview()).sequence).toBe(1);
    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "pat@example.org", "sam@example.org"]);
    for (const mail of sent) {
      const [file] = mail.attachments!;
      expect(file.contentType).toBe("text/calendar; method=REQUEST; charset=UTF-8");
      expect(file.content).toContain(`UID:${row.icalUid}`);
      expect(file.content).toContain("SEQUENCE:1");
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
      expect(file.content).toContain(`mailto:${mail.to}`);
    }
    expect(sent.find((s) => s.to === "sam@example.org")!.subject).toBe("Your interview has moved");
  });

  it("removing an interviewer sends them METHOD:CANCEL with the same UID and the raised SEQUENCE; the new one is added with the booked email", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", interviewerIds: [w.pat.id], mode: "ics" });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [w.lee.id]))).ok).toBe(true);
    await flush();
    const sent = await emails();
    const removed = sent.find((s) => s.to === "pat@example.org")!;
    expect(removed.attachments![0].content).toContain("METHOD:CANCEL");
    expect(removed.attachments![0].content).toContain(`UID:${row.icalUid}`);
    expect(removed.attachments![0].content).toContain("SEQUENCE:1");
    const added = sent.find((s) => s.to === "lee@example.org")!;
    expect(added.attachments![0].content).toContain("METHOD:REQUEST");
    expect(added.subject).toBe("Interview: Sam Rivera for Organist");
    // Only the people whose calendars change are emailed, and the candidate hears the interviewers changed.
    expect(sent.map((s) => s.to).sort()).toEqual(["lee@example.org", "pat@example.org", "sam@example.org"]);
  });

  it("a quiet change leaves SEQUENCE alone and emails nobody; Meet is refused", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", mode: "ics" });
    expect((await changeInterview(w.hm, row.id, changeForm(row, [], { note: "A quiet edit" }))).ok).toBe(true);
    await flush();
    expect((await firstInterview()).sequence).toBe(0);
    expect(await emails()).toHaveLength(0);
    const meet = await changeInterview(w.hm, row.id, changeForm(row, [], { placeKind: "meet", place: "" }));
    expect(meet.ok).toBe(false);
  });

  it("two changes at once raise SEQUENCE to 1 then 2, never 1 twice", async () => {
    const w = await world({ connected: false });
    const row = await booked(w, { placeKind: "in_person", place: "Fellowship hall", mode: "ics" });
    const a = new Date(row.startsAt!.getTime() + 3_600_000).toISOString();
    const b = new Date(row.startsAt!.getTime() + 7_200_000).toISOString();
    const [one, two] = await Promise.all([
      changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: a })),
      changeInterview(w.hm, row.id, changeForm(row, [], { startsAt: b })),
    ]);
    expect(one.ok && two.ok).toBe(true);
    await flush();
    expect((await firstInterview()).sequence).toBe(2);
    const sequences = (await emails()).filter((e) => e.to === "sam@example.org").map((e) => /SEQUENCE:(\d+)/.exec(e.attachments![0].content)![1]).sort();
    expect(sequences).toEqual(["1", "2"]);
  });
});
