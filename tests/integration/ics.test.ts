import { describe, expect, it } from "vitest";
import { addressOf, buildInvite, escapeIcsText, foldIcsLine, icsContentType, icsTime } from "@/data/comms/ics";

/** Story 14.2 (E14-REQ-16): the pure `.ics` builder. */

const input = {
  method: "REQUEST" as const,
  uid: "interview-abc@app.example.org",
  sequence: 0,
  stamp: new Date("2027-01-05T12:00:00Z"),
  start: new Date("2027-01-11T17:30:00Z"),
  end: new Date("2027-01-11T18:30:00Z"),
  summary: "Interview: Sam Rivera (Organist)",
  location: "13400 Bell Road, Lemont, IL 60439",
  description: "Role: Organist",
  organizerEmail: "hiring@church.example.org",
  attendeeEmail: "sam@example.org",
  attendeeName: "Sam Rivera",
};

describe("buildInvite", () => {
  it("emits METHOD, one VEVENT, UID, SEQUENCE, DTSTAMP, DTSTART, DTEND, SUMMARY, LOCATION, DESCRIPTION in UTC with CRLF", () => {
    const text = buildInvite(input);
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.split("\r\n").every((l) => !l.includes("\n"))).toBe(true);
    for (const line of [
      "BEGIN:VCALENDAR",
      "METHOD:REQUEST",
      "UID:interview-abc@app.example.org",
      "SEQUENCE:0",
      "DTSTAMP:20270105T120000Z",
      "DTSTART:20270111T173000Z",
      "DTEND:20270111T183000Z",
      "SUMMARY:Interview: Sam Rivera (Organist)",
      "LOCATION:13400 Bell Road\\, Lemont\\, IL 60439",
      "DESCRIPTION:Role: Organist",
      "ORGANIZER:mailto:hiring@church.example.org",
      "STATUS:CONFIRMED",
    ]) expect(text).toContain(`${line}\r\n`);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it("lists exactly one ATTENDEE, its recipient, and no other address but the organizer's", () => {
    const text = buildInvite(input);
    expect(text.match(/^ATTENDEE/gm)).toHaveLength(1);
    expect(text).toContain("mailto:sam@example.org");
    const addresses = new Set(text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi));
    // The UID is `interview-<id>@<host>`, which looks like an address; the host is the app's.
    expect([...addresses].sort()).toEqual(["hiring@church.example.org", "interview-abc@app.example.org", "sam@example.org"]);
  });

  it("CANCEL adds STATUS:CANCELLED", () => {
    const text = buildInvite({ ...input, method: "CANCEL", sequence: 1 });
    expect(text).toContain("METHOD:CANCEL\r\n");
    expect(text).toContain("STATUS:CANCELLED\r\n");
    expect(text).toContain("SEQUENCE:1\r\n");
    expect(icsContentType("CANCEL")).toBe("text/calendar; method=CANCEL; charset=UTF-8");
  });

  it("escapes backslash, semicolon, comma and newline; folds lines over 75 octets", () => {
    expect(escapeIcsText("a;b,c\\d\ne")).toBe("a\\;b\\,c\\\\d\\ne");
    const text = buildInvite({ ...input, summary: "Round 2; panel, Zoom\nsecond line", description: "x".repeat(200) });
    expect(text).toContain("SUMMARY:Round 2\\; panel\\, Zoom\\nsecond line\r\n");
    for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Unfolding gives the original value back.
    expect(text.replace(/\r\n /g, "")).toContain(`DESCRIPTION:${"x".repeat(200)}\r\n`);
  });

  it("never splits a multi-byte character when folding", () => {
    const lines = foldIcsLine(`SUMMARY:${"é".repeat(60)}`);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((l, i) => (i === 0 ? l : l.slice(1))).join("")).toBe(`SUMMARY:${"é".repeat(60)}`);
    for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });

  it("times are UTC with a Z; addressOf reads a From header", () => {
    expect(icsTime(new Date("2027-03-14T19:00:00Z"))).toBe("20270314T190000Z");
    expect(addressOf("Hiring dashboard <test@example.org>")).toBe("test@example.org");
    expect(addressOf("plain@example.org")).toBe("plain@example.org");
  });
});
