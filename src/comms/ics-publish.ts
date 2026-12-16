import { escapeIcsText, foldIcsLine, icsTime } from "./ics";

/**
 * Epic 14, story 14.4 (E14-REQ-33): the "Add to calendar" file the candidate
 * downloads from `/my`. `METHOD:PUBLISH` with the interview's own UID and
 * SEQUENCE and no ATTENDEE or ORGANIZER, so a calendar adds or updates the event
 * without asking the candidate to reply, and the file holds no address. Pure.
 */
export type PublishInput = {
  uid: string;
  sequence: number;
  stamp: Date;
  start: Date;
  end: Date;
  summary: string;
  location?: string | null;
  description?: string | null;
};

export const PUBLISH_FILENAME = "interview.ics";

export function buildPublishIcs(input: PublishInput): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hiring dashboard//Interview//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.uid.replace(/[^\w.@+-]/g, "")}`,
    `SEQUENCE:${input.sequence}`,
    `DTSTAMP:${icsTime(input.stamp)}`,
    `DTSTART:${icsTime(input.start)}`,
    `DTEND:${icsTime(input.end)}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
  ];
  if (input.location) lines.push(`LOCATION:${escapeIcsText(input.location)}`);
  if (input.description) lines.push(`DESCRIPTION:${escapeIcsText(input.description)}`);
  lines.push("STATUS:CONFIRMED", "TRANSP:OPAQUE", "END:VEVENT", "END:VCALENDAR");
  return lines.flatMap(foldIcsLine).join("\r\n") + "\r\n";
}
