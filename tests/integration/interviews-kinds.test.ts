// Types, places, calendar files and the sent message.

import { describe, expect, it, vi } from "vitest";
import { bookInterview, listInterviews } from "@/data/access/interviews";
import { listContacts, listMessages } from "@/data/access/messages";
import { message } from "@/data/comms/schema";
import { INTERVIEW_LENGTHS, INTERVIEW_TYPES } from "@/data/hiring/scheduling-settings";
import { interview, schedulingSettings } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { readFakeState } from "@/data/platform/google-calendar/fake-state";
import { flush, world, form, emails, events, setUpFile } from "./interviews-setup";

setUpFile();

describe("interview types (story 14.2)", () => {
  it("the interview stores the type's label; the email and the event show it; it stays after the old list column changes", async () => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ typeId: "video", lengthMinutes: 90 }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    expect((await getDb().select().from(interview))[0]).toMatchObject({ typeName: "Video", lengthMinutes: 90, placeKind: "meet" });
    expect((await emails())[0].text).toContain("Interview: Video");
    const event = (await readFakeState()).calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
    expect(String((event.body as { description: string }).description)).toContain("Interview: Video");

    await getDb().update(schedulingSettings).set({ interviewTypes: [{ id: "video", name: "Renamed" }] });
    expect((await listInterviews(hm, sam, new Date())).items[0]).toMatchObject({ typeName: "Video", lengthMinutes: 90 });
  });

  it("the three types are Phone, Video and In person", () => {
    expect(INTERVIEW_TYPES.map((t) => [t.id, t.label])).toEqual([["phone", "Phone"], ["video", "Video"], ["in_person", "In person"]]);
  });

  it.each([
    ["phone", "Phone", "(630) 555-0142"],
    ["in_person", "In person", "Fellowship hall"],
  ])("a %s interview stores the label %s", async (typeId, typeName, place) => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ typeId, placeKind: typeId, place }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect((await getDb().select().from(interview))[0]).toMatchObject({ typeName });
  });

  it.each([30, 90])("a %i-minute length is accepted", async (lengthMinutes) => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ lengthMinutes }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect((await getDb().select().from(interview))[0]).toMatchObject({ lengthMinutes });
  });

  it("any other length is refused", async () => {
    expect(INTERVIEW_LENGTHS).toEqual([30, 60, 90]);
    const { hm, sam } = await world();
    expect(await bookInterview(hm, sam, form({ lengthMinutes: 45 }))).toMatchObject({ ok: false, error: { fields: { lengthMinutes: "Choose 30, 60 or 90 minutes." } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });

  it("an unknown type is refused", async () => {
    const { hm, sam } = await world();
    expect(await bookInterview(hm, sam, form({ typeId: "nope" }))).toMatchObject({ ok: false, error: { fields: { typeId: expect.any(String) } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });
});

describe("where it happens", () => {
  it("a phone interview says we'll call the number, in the email and the Google event", async () => {
    const { hm, sam } = await world();
    const result = await bookInterview(hm, sam, form({ typeId: "phone", placeKind: "phone", place: "630-555-0142" }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    expect((await emails())[0].text).toContain("We'll call you at (630) 555-0142");
    const event = (await readFakeState()).calls.find((c) => c.method === "POST" && c.path.endsWith("/events"))!;
    expect((event.body as { location?: string }).location).toBe("We'll call you at (630) 555-0142");
  });

  it("an in-person interview needs an address", async () => {
    const { hm, sam } = await world();
    expect(await bookInterview(hm, sam, form({ typeId: "in_person", placeKind: "in_person", place: "  " }))).toMatchObject({ ok: false, error: { fields: { place: expect.any(String) } } });
  });
});

describe("book, `.ics` path (E14-REQ-16)", () => {
  it("not connected: the candidate and each staff interviewer get their own file; UID and SEQUENCE agree; one ATTENDEE each", async () => {
    const { hm, pat, lee, sam } = await world({ connected: false });
    const result = await bookInterview(hm, sam, form({ placeKind: "in_person", place: "Fellowship hall", interviewerIds: [pat.id, lee.id] }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    expect(result.data.via).toBe("ics");
    await flush();

    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ via: "ics", googleEventId: null, sequence: 0, calendarOwnerId: null, place: "Fellowship hall" });
    expect(row.icalUid).toBe(`interview-${row.id}@localhost:3000`);

    const sent = await emails();
    expect(sent.map((s) => s.to).sort()).toEqual(["hm@example.org", "lee@example.org", "pat@example.org", "sam@example.org"]);
    expect(sent.every((s) => s.attachments?.length === 1)).toBe(true);
    for (const mail of sent) {
      const [file] = mail.attachments!;
      expect(file.filename).toBe("invite.ics");
      expect(file.contentType).toBe("text/calendar; method=REQUEST; charset=UTF-8");
      expect(file.content).toContain(`UID:${row.icalUid}`);
      expect(file.content).toContain("SEQUENCE:0");
      expect(file.content).toMatch(/DTSTART:\d{8}T\d{6}Z/);
      expect(file.content.match(/^ATTENDEE/gm)).toHaveLength(1);
      expect(file.content).toContain(`mailto:${mail.to}`);
      // Nobody else's address, no token (INV-1, INV-8).
      const others = ["sam@example.org", "pat@example.org", "lee@example.org", "hm@example.org"].filter((a) => a !== mail.to);
      for (const other of others) expect(file.content).not.toContain(other);
      expect(file.content).not.toContain("/my/open/");
      expect(mail.replyTo).toBe("hm@example.org");
    }
    const candidate = sent.find((s) => s.to === "sam@example.org")!;
    expect(candidate.subject).toBe("Your interview is booked");
    expect(candidate.text).toContain("A calendar invite is attached");
    const staff = sent.find((s) => s.to === "pat@example.org")!;
    expect(staff.subject).toBe("Interview: Sam Rivera for Organist");
    expect(staff.text).toContain("Fellowship hall");
    expect(staff.text).toContain(`/roles/`);
    // The attachment is never stored with the message.
    const [m] = await getDb().select().from(message);
    expect(JSON.stringify(m)).not.toContain("BEGIN:VCALENDAR");

    const [sentEvent] = await events("interview.invites_sent");
    expect(sentEvent.details).toEqual({ sent: 3, failed: 0 });
    expect((await events("interview.scheduled"))[0].details).toMatchObject({ via: "ics", interviewerCount: 3 });
  });

  it("a staff send failing is counted and logged by interview id only; the booking stands", async () => {
    const { hm, pat, sam } = await world({ connected: false });
    expect((await bookInterview(hm, sam, form({ placeKind: "phone", place: "(630) 555-0100", interviewerIds: [pat.id] }))).ok).toBe(true);
    process.env.EMAIL_TRANSPORT = "resend-missing-key";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await flush();
    const failedLines = logged.mock.calls.filter((c) => c[0] === "interview.invite_failed");
    expect(failedLines).toHaveLength(2);
    expect(JSON.stringify(failedLines)).not.toContain("@");
    expect((await events("interview.invites_sent"))[0].details).toEqual({ sent: 0, failed: 2 });
    expect((await getDb().select().from(interview))).toHaveLength(1);
  });

  it("meet is refused by email (it needs the calendar), and Meet with no calendar connected is refused", async () => {
    const { hm, sam } = await world({ connected: false });
    const result = await bookInterview(hm, sam, form({ mode: "ics" }));
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { placeKind: expect.stringContaining("Google Meet needs the connected calendar") } } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });
});

describe("a Sent `interview` message (E14-REQ-17, INV-5)", () => {
  it("counts as contact", async () => {
    const { hm, sam } = await world();
    expect((await bookInterview(hm, sam, form())).ok).toBe(true);
    await flush();
    const { lastContact } = await listContacts(hm, sam, new Date());
    expect(lastContact).toBeTruthy();
    expect(lastContact?.noContact).toBe(false);
  });

  it("a Failed one shows no Retry and no Send again", async () => {
    const { hm, sam } = await world();
    expect((await bookInterview(hm, sam, form())).ok).toBe(true);
    process.env.EMAIL_TRANSPORT = "resend-missing-key";
    vi.spyOn(console, "error").mockImplementation(() => {});
    await flush();
    const [item] = await listMessages(hm, sam);
    expect(item).toMatchObject({ kind: "interview", status: "failed", retryable: false, resendable: false });
  });
});
