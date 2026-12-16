/**
 * Epic 14, story 14.2 (E14-REQ-16, RFC 5545 and 5546): one `.ics` invite, built
 * as text. Pure: no clock (the caller passes `stamp`), no environment. Each file
 * lists exactly one ATTENDEE, its recipient, so no recipient sees another's
 * address (INV-8). Times are UTC. Text is escaped and lines are folded at 75
 * octets and end with CRLF.
 */

export type InviteMethod = "REQUEST" | "CANCEL";

export type InviteInput = {
  method: InviteMethod;
  uid: string;
  sequence: number;
  /** DTSTAMP: when this version of the invite was made. */
  stamp: Date;
  start: Date;
  end: Date;
  summary: string;
  location?: string | null;
  description?: string | null;
  /** The ORGANIZER address (the From address of the app's emails). */
  organizerEmail: string;
  attendeeEmail: string;
  attendeeName?: string | null;
};

/** `YYYYMMDDTHHMMSSZ`. */
export function icsTime(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Backslash, semicolon, comma and line breaks, as RFC 5545 §3.3.11 requires for TEXT values. */
export function escapeIcsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

/** Folds one content line: no line longer than 75 octets, continuation lines start with a space, never splitting a character. */
export function foldIcsLine(line: string): string[] {
  if (encoder.encode(line).length <= 75) return [line];
  const out: string[] = [];
  let current = "";
  let size = 0;
  // A continuation line starts with one space, so it holds 74 octets of text.
  let limit = 75;
  for (const char of line) {
    const width = encoder.encode(char).length;
    if (size + width > limit) {
      out.push(out.length === 0 ? current : ` ${current}`);
      current = "";
      size = 0;
      limit = 74;
    }
    current += char;
    size += width;
  }
  if (current) out.push(out.length === 0 ? current : ` ${current}`);
  return out;
}

/** A parameter value in double quotes with the characters that would break it removed. */
function quoted(value: string): string {
  return `"${value.replace(/["\r\n]/g, "").replace(/[\u0000-\u001f]/g, "")}"`;
}

/** The invite file's text. */
export function buildInvite(input: InviteInput): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hiring dashboard//Interview//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${input.method}`,
    "BEGIN:VEVENT",
    `UID:${input.uid}`,
    `SEQUENCE:${input.sequence}`,
    `DTSTAMP:${icsTime(input.stamp)}`,
    `DTSTART:${icsTime(input.start)}`,
    `DTEND:${icsTime(input.end)}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
  ];
  if (input.location) lines.push(`LOCATION:${escapeIcsText(input.location)}`);
  if (input.description) lines.push(`DESCRIPTION:${escapeIcsText(input.description)}`);
  lines.push(`ORGANIZER:mailto:${input.organizerEmail}`);
  const name = input.attendeeName?.trim();
  lines.push(`ATTENDEE;${name ? `CN=${quoted(name)};` : ""}ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${input.attendeeEmail}`);
  lines.push(`STATUS:${input.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`, "TRANSP:OPAQUE", "END:VEVENT", "END:VCALENDAR");
  return lines.flatMap(foldIcsLine).join("\r\n") + "\r\n";
}

/** The bare address of a From header: `Hiring <a@b.org>` becomes `a@b.org`. */
export function addressOf(from: string): string {
  const match = /<([^<>\s]+)>\s*$/.exec(from.trim());
  return (match ? match[1] : from.trim()) || "onboarding@resend.dev";
}

/** The attachment every `.ics` email carries (E14-REQ-16). */
export const ICS_FILENAME = "invite.ics";
export function icsContentType(method: InviteMethod): string {
  return `text/calendar; method=${method}; charset=UTF-8`;
}
